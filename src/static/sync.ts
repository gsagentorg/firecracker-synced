import {ref} from 'vue'
import {ConvergedError, createSlotSync, type SlotSync} from '@slot-sync/slotsyncjs'
import {roomEngine, type RemoteActions, type RemoteSnapshot} from './room-engine.ts'

const SLOT_ID = 'room'
const LEAD_MS = 4000

const gatewayUrl = import.meta.env.VITE_SLOTSYNC_GATEWAY_URL as string | undefined
const cid = (import.meta.env.VITE_SLOTSYNC_CID as string | undefined) || 'firecracker-synced'

type SyncStatus = 'disabled' | 'anonymous' | 'connecting' | 'ready' | 'error'

export const syncStatus = ref<SyncStatus>('disabled')
export const syncError = ref('')

interface RoomSlot {
    v: 1
    players: Array<{id: string, number: number}>
    runSeq: number
    run: {id: number, startedAt: number} | null
    epoch: number
    priorOrder: Array<string>
    epochOp?: string
}

let sdk: SlotSync | null = null
let started = false
let unsubscribe: (() => void) | null = null
let queue: Promise<unknown> = Promise.resolve()

const REJOIN_MAX_ATTEMPTS = 4
let seenEpoch = -1
let rejoinDeadline = 0
let rejoinAttempts = 0
let rejoinTimer: number | null = null

const HEARTBEAT_MS = 5000
const PRESENCE_POLL_MS = 10000
const PRESENCE_TTL_MS = 20000
const PRUNE_AFTER_MS = 60000
let presenceTimer: number | null = null
let presencePollTimer: number | null = null
let lastSlot: RoomSlot | null = null
const offlineSince = new Map<string, number>()

function redirectUri(): string {
    return location.origin + location.pathname
}

function ensureSdk(): SlotSync | null {
    if (sdk) {
        return sdk
    }
    if (!gatewayUrl) {
        return null
    }
    sdk = createSlotSync({
        gatewayUrl,
        cid,
        redirectUri: redirectUri()
    })
    return sdk
}

function getOrCreatePlayerId(): string {
    let id = localStorage.getItem('playerId')
    if (!id) {
        id = crypto.randomUUID()
        localStorage.setItem('playerId', id)
    }
    return id
}

function parseSlot(bytes: Uint8Array): RoomSlot | null {
    try {
        const raw = JSON.parse(new TextDecoder().decode(bytes)) as Partial<RoomSlot>
        if (!raw || !Array.isArray(raw.players)) {
            return null
        }
        const players = raw.players
            .filter(player => player && typeof player.id === 'string')
            .map((player, index) => ({id: player.id, number: typeof player.number === 'number' ? player.number : index + 1}))
        const run = raw.run && typeof raw.run.startedAt === 'number'
            ? {id: typeof raw.run.id === 'number' ? raw.run.id : 1, startedAt: raw.run.startedAt}
            : null
        const epoch = typeof raw.epoch === 'number' ? raw.epoch : 0
        const priorOrder = Array.isArray(raw.priorOrder)
            ? raw.priorOrder.filter((id): id is string => typeof id === 'string')
            : []
        const epochOp = typeof raw.epochOp === 'string' ? raw.epochOp : undefined
        return {v: 1, players, runSeq: typeof raw.runSeq === 'number' ? raw.runSeq : 0, run, epoch, priorOrder, epochOp}
    } catch {
        return null
    }
}

function toSnapshot(slot: RoomSlot): RemoteSnapshot {
    return {players: slot.players, run: slot.run}
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(task, task)
    queue = next.catch(() => undefined)
    return next
}

function emptySlot(): RoomSlot {
    return {v: 1, players: [], runSeq: 0, run: null, epoch: 0, priorOrder: []}
}

function decodeSlot(old: string | Uint8Array | null): RoomSlot {
    if (old === null) {
        return emptySlot()
    }
    const bytes = typeof old === 'string' ? new TextEncoder().encode(old) : old
    return parseSlot(bytes) ?? emptySlot()
}

const MAX_CAS_ATTEMPTS = 6

function scheduleRejoin(epoch: number, force = false): void {
    if (!force && rejoinTimer !== null) {
        return
    }
    if (rejoinAttempts >= REJOIN_MAX_ATTEMPTS) {
        return
    }
    if (rejoinTimer !== null) {
        clearTimeout(rejoinTimer)
        rejoinTimer = null
    }
    const delay = 200 + Math.random() * 1000 + rejoinAttempts * 300
    rejoinTimer = window.setTimeout(() => {
        rejoinTimer = null
        rejoinAttempts += 1
        void rejoin(epoch)
    }, delay)
}

async function rejoin(epoch: number): Promise<void> {
    await mutate((slot, myId) => {
        if (slot.epoch !== epoch || slot.players.some(player => player.id === myId)) {
            return null
        }
        const nextNumber = slot.players.reduce((max, player) => Math.max(max, player.number), 0) + 1
        slot.players.push({id: myId, number: nextNumber})
        const rank = new Map(slot.priorOrder.map((id, index) => [id, index]))
        slot.players.sort((a, b) => {
            const rankA = rank.has(a.id) ? rank.get(a.id)! : Number.MAX_SAFE_INTEGER
            const rankB = rank.has(b.id) ? rank.get(b.id)! : Number.MAX_SAFE_INTEGER
            return rankA - rankB || a.number - b.number
        })
        slot.players.forEach((player, index) => {
            player.number = index + 1
        })
        slot.run = null
        return slot
    })
}

function applySlot(slot: RoomSlot): void {
    lastSlot = slot
    roomEngine.applyRemote(toSnapshot(slot))
    const myId = getOrCreatePlayerId()
    const hasMe = slot.players.some(player => player.id === myId)
    if (slot.epoch > seenEpoch) {
        seenEpoch = slot.epoch
        rejoinAttempts = 0
        rejoinDeadline = Date.now() + 8000
        if (!hasMe) {
            scheduleRejoin(slot.epoch, true)
        }
        return
    }
    if (!hasMe && Date.now() < rejoinDeadline && rejoinAttempts < REJOIN_MAX_ATTEMPTS && rejoinTimer === null) {
        scheduleRejoin(slot.epoch)
    }
}

/**
 * 乐观读改写：mutator 返回 null 表示无需改（ConvergedError）。
 * 每次 412 后 SDK 会重新网络 GET 并再次调用 mutator；超过 MAX_CAS_ATTEMPTS 视为失败并报给 UI。
 */
function mutate(mutator: (slot: RoomSlot, myId: string) => RoomSlot | null): Promise<void> {
    return enqueue(async () => {
        const client = ensureSdk()
        if (!client) {
            return
        }
        const myId = getOrCreatePlayerId()
        try {
            let lastSlotState: RoomSlot = emptySlot()
            await client.putConditional(SLOT_ID, (old, attempts) => {
                if (attempts >= MAX_CAS_ATTEMPTS) {
                    throw new Error('sync conflict: too many concurrent edits, please retry')
                }
                const current = decodeSlot(old)
                lastSlotState = current
                const next = mutator(current, myId)
                if (next === null) {
                    throw new ConvergedError('no change')
                }
                lastSlotState = next
                return JSON.stringify(next)
            })
            applySlot(lastSlotState)
            syncError.value = ''
        } catch (e) {
            syncError.value = (e as Error).message || String(e)
        }
    })
}

const actions: RemoteActions = {
    ignite: () => {
        const startedAt = Date.now() + LEAD_MS
        void mutate(slot => {
            if (slot.run) {
                return null
            }
            slot.run = {id: slot.runSeq + 1, startedAt}
            slot.runSeq += 1
            return slot
        })
    },
    reset: () => {
        void mutate(slot => {
            if (!slot.run) {
                return null
            }
            slot.run = null
            return slot
        })
    },
    sortPlayers: playerIds => {
        void mutate(slot => {
            const map = new Map(slot.players.map(player => [player.id, player]))
            const sorted: Array<{id: string, number: number}> = []
            for (const id of playerIds) {
                const player = map.get(id)
                if (player && !sorted.includes(player)) {
                    sorted.push(player)
                }
            }
            for (const player of slot.players) {
                if (!sorted.includes(player)) {
                    sorted.push(player)
                }
            }
            slot.players = sorted
            slot.run = null
            return slot
        })
    },
    removePlayer: playerId => {
        void mutate(slot => {
            slot.players = slot.players.filter(player => player.id !== playerId)
            slot.players.forEach((player, index) => {
                player.number = index + 1
            })
            slot.run = null
            return slot
        })
    },
    resetPlayerNumbers: () => {
        void mutate(slot => {
            if (slot.players.every((player, index) => player.number === index + 1)) {
                return null
            }
            slot.players.forEach((player, index) => {
                player.number = index + 1
            })
            return slot
        })
    },
    resetRoster: () => {
        const opId = crypto.randomUUID()
        void mutate(slot => {
            if (slot.epochOp === opId) {
                return null
            }
            slot.epoch = (slot.epoch || 0) + 1
            slot.priorOrder = slot.players.map(player => player.id)
            slot.epochOp = opId
            slot.players = []
            slot.run = null
            return slot
        })
    }
}

async function startSynced(): Promise<void> {
    const client = ensureSdk()
    if (!client) {
        return
    }
    if (started) {
        return
    }
    started = true
    const myId = getOrCreatePlayerId()
    roomEngine.setRemote(myId, actions)

    await mutate(slot => {
        if (slot.players.some(player => player.id === myId)) {
            return null
        }
        const nextNumber = slot.players.reduce((max, player) => Math.max(max, player.number), 0) + 1
        slot.players.push({id: myId, number: nextNumber})
        slot.run = null
        return slot
    })

    unsubscribe = client.subscribe(SLOT_ID, bytes => {
        if (!bytes) {
            return
        }
        const remote = parseSlot(bytes)
        if (remote) {
            applySlot(remote)
        }
    })
    startPresence()
    syncStatus.value = 'ready'
}

function presenceSid(playerId: string): string {
    return 'presence-' + playerId
}

async function beatPresence(): Promise<void> {
    const client = ensureSdk()
    if (!client) {
        return
    }
    const myId = getOrCreatePlayerId()
    if (lastSlot && !lastSlot.players.some(player => player.id === myId)) {
        return
    }
    try {
        await client.put(presenceSid(myId), JSON.stringify({at: Date.now()}))
    } catch {
        // transient; next beat retries
    }
}

function onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
        void beatPresence()
        void pollPresence()
    }
}

function startPresence(): void {
    stopPresence()
    void beatPresence()
    void pollPresence()
    presenceTimer = window.setInterval(() => {
        void beatPresence()
    }, HEARTBEAT_MS)
    presencePollTimer = window.setInterval(() => {
        void pollPresence()
    }, PRESENCE_POLL_MS)
    document.addEventListener('visibilitychange', onVisibilityChange)
}

function stopPresence(): void {
    if (presenceTimer !== null) {
        clearInterval(presenceTimer)
        presenceTimer = null
    }
    if (presencePollTimer !== null) {
        clearInterval(presencePollTimer)
        presencePollTimer = null
    }
    document.removeEventListener('visibilitychange', onVisibilityChange)
}

async function pollPresence(): Promise<void> {
    const client = ensureSdk()
    if (!client) {
        return
    }
    try {
        const result = await client.list({start: 0, end: 1000})
        const now = Date.now()
        const online = new Set<string>()
        for (const meta of result.slots) {
            if (!meta.sid.startsWith('presence-')) {
                continue
            }
            const updatedAt = Date.parse(meta.updated_at)
            if (!Number.isNaN(updatedAt) && now - updatedAt <= PRESENCE_TTL_MS) {
                online.add(meta.sid.slice('presence-'.length))
            }
        }
        roomEngine.setPresence(Array.from(online))
        await pruneOffline(online)
    } catch {
        // transient errors / rate limits: retry on next tick
    }
}

async function pruneOffline(online: Set<string>): Promise<void> {
    const slot = lastSlot
    if (!slot) {
        return
    }
    const myId = getOrCreatePlayerId()
    const now = Date.now()
    const stale: Array<string> = []
    for (const player of slot.players) {
        if (player.id === myId) {
            continue
        }
        if (online.has(player.id)) {
            offlineSince.delete(player.id)
            continue
        }
        const since = offlineSince.get(player.id)
        if (since === undefined) {
            offlineSince.set(player.id, now)
        } else if (now - since >= PRUNE_AFTER_MS) {
            stale.push(player.id)
        }
    }
    for (const id of Array.from(offlineSince.keys())) {
        if (!slot.players.some(player => player.id === id)) {
            offlineSince.delete(id)
        }
    }
    if (stale.length === 0 || slot.run) {
        return
    }
    const staleSet = new Set(stale)
    await mutate(s => {
        const remove = new Set<string>()
        for (const player of s.players) {
            if (player.id !== myId && staleSet.has(player.id) && !online.has(player.id)) {
                remove.add(player.id)
            }
        }
        if (remove.size === 0) {
            return null
        }
        s.players = s.players.filter(player => !remove.has(player.id))
        s.players.forEach((player, index) => {
            player.number = index + 1
        })
        s.run = null
        return s
    })
    const client = ensureSdk()
    for (const id of stale) {
        client?.delete(presenceSid(id)).catch(() => undefined)
    }
}

export function syncConfigured(): boolean {
    return Boolean(gatewayUrl)
}

export async function initSync(): Promise<void> {
    const client = ensureSdk()
    if (!client) {
        syncStatus.value = 'disabled'
        return
    }
    const params = new URLSearchParams(location.search)
    const isCallback = params.has('code') && params.has('state')
    try {
        syncStatus.value = 'connecting'
        if (isCallback) {
            await client.auth.login()
        }
        if (client.auth.status === 'authenticated') {
            await startSynced()
        } else {
            syncStatus.value = 'anonymous'
        }
    } catch (e) {
        syncError.value = (e as Error).message || String(e)
        syncStatus.value = 'error'
    }
}

export async function loginSync(): Promise<void> {
    const client = ensureSdk()
    if (!client) {
        return
    }
    try {
        syncError.value = ''
        await client.auth.login()
        if (client.auth.status === 'authenticated') {
            await startSynced()
        }
    } catch (e) {
        syncError.value = (e as Error).message || String(e)
        syncStatus.value = 'error'
    }
}

export async function logoutSync(): Promise<void> {
    const client = ensureSdk()
    if (!client) {
        return
    }
    try {
        stopPresence()
        // 退出 = 离开房间：把自己的玩家从 slot 里移除并重编号，避免留幽灵玩家
        try {
            const myId = getOrCreatePlayerId()
            await mutate(slot => {
                if (!slot.players.some(player => player.id === myId)) {
                    return null
                }
                slot.players = slot.players.filter(player => player.id !== myId)
                slot.players.forEach((player, index) => {
                    player.number = index + 1
                })
                slot.run = null
                return slot
            })
            try {
                await client.delete(presenceSid(myId))
            } catch {
                // ignore
            }
        } catch {
            // 离线/网络失败也继续退出登录
        }
        unsubscribe?.()
        unsubscribe = null
        started = false
        await client.auth.logout()
    } finally {
        roomEngine.clearRemote()
        location.reload()
    }
}
