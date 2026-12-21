import {PlayerDto, PlayerGameData, StrandType} from '../model.ts'

const FIRECRACKER_DURATION = 980
const SINGLE_STRAND_DURATION = 4000
const FIRST_STRAND_DURATION = 4500
const MIDDLE_STRAND_DURATION = 6750
const LAST_STRAND_DURATION = 6250

const BLESSINGS = [
    '新的一年开始了，祝您万事如意！',
    '祝愿您在新的一年里快乐常伴，心想事成！',
    '愿新的一年带给你更多的喜悦和收获！',
    '新年到来，愿所有的不快都随风而去，只留下美好回忆！',
    '愿新的一年里，您的梦想都能实现！',
    '在这个新年的时刻，祝您阖家欢乐，健康平安！',
    '新的一年，新的开始，愿一切顺利，心情愉快！',
    '愿新的一年里的每一天都充满阳光和希望！',
    '祝你新的一年心想事成，美梦成真！',
    '新年到来，愿您的未来更加光明！'
]

interface StrandState {
    ignited: boolean
    finished: boolean
    igniteTime: number | null
    duration: number | null
}

interface BlessingState {
    visible: boolean
    content: string
}

interface PlayerRecord {
    id: string
    number: number
    strand: StrandState
    blessing: BlessingState
}

type GameDataListener = (data: PlayerGameData) => void

interface RemotePlayer {
    id: string
    number: number
}

interface RemoteRun {
    id: number
    startedAt: number
}

interface RemoteSnapshot {
    players: Array<RemotePlayer>
    run: RemoteRun | null
}

interface RemoteActions {
    ignite(): void
    reset(): void
    sortPlayers(playerIds: Array<string>): void
    removePlayer(playerId: string): void
    resetPlayerNumbers(): void
    resetRoster(): void
}

function newStrandState(): StrandState {
    return {ignited: false, finished: false, igniteTime: null, duration: null}
}

function newBlessingState(): BlessingState {
    return {visible: false, content: ''}
}

function strandDuration(index: number, size: number): number {
    if (size === 1) {
        return SINGLE_STRAND_DURATION
    }
    if (index === 0) {
        return FIRST_STRAND_DURATION
    }
    if (index === size - 1) {
        return LAST_STRAND_DURATION
    }
    return MIDDLE_STRAND_DURATION
}

/**
 * 浏览器内的房间状态机，行为对齐原后端 Room.java：
 * 单人模式下立即可用；多人/跨设备同步不在纯静态能力范围内。
 */
class RoomEngine {
    private players: Array<PlayerRecord> = []
    private nextPlayerNumber = 1
    private strands = {ignited: false, finished: false, currentIndex: -1}
    private strandTimer: number | null = null
    private blessingTimer: number | null = null
    private listeners = new Map<string, Set<GameDataListener>>()
    private remote = false
    private localPlayerId: string | null = null
    private remoteActions: RemoteActions | null = null
    private remoteRun: RemoteRun | null = null
    private remoteTimer: number | null = null
    private lastRemoteKey = ''
    private blessingTexts = new Map<string, string>()
    private onlineIds: Set<string> | null = null

    join(playerId: string | null): string {
        if (this.remote) {
            const id = this.localPlayerId ?? playerId ?? crypto.randomUUID()
            if (!this.players.some(player => player.id === id)) {
                this.players.push({
                    id,
                    number: this.players.length + 1,
                    strand: newStrandState(),
                    blessing: newBlessingState()
                })
            }
            return id
        }
        if (playerId) {
            const existing = this.players.find(player => player.id === playerId)
            if (existing) {
                return existing.id
            }
        }
        let id: string
        do {
            id = crypto.randomUUID()
        } while (this.players.some(player => player.id === id))
        this.players.push({
            id,
            number: this.nextPlayerNumber++,
            strand: newStrandState(),
            blessing: newBlessingState()
        })
        this.resetStrandsInternal()
        this.emitAll()
        return id
    }

    getPlayers(): Array<PlayerDto> {
        return this.players.map(player => ({
            id: player.id,
            number: player.number,
            connected: this.isConnected(player.id)
        }))
    }

    setPresence(ids: Array<string>): void {
        this.onlineIds = new Set(ids)
        if (this.remote) {
            this.emitAll()
        }
    }

    private isConnected(playerId: string): boolean {
        return this.onlineIds === null || this.onlineIds.has(playerId)
    }

    removePlayer(playerId: string): void {
        if (this.remote) {
            this.remoteActions?.removePlayer(playerId)
            return
        }
        const index = this.players.findIndex(player => player.id === playerId)
        if (index === -1) {
            return
        }
        this.players.splice(index, 1)
        this.listeners.delete(playerId)
        this.resetStrandsInternal()
        this.emitAll()
    }

    sortPlayers(playerIds: Array<string>): void {
        if (this.remote) {
            this.remoteActions?.sortPlayers(playerIds)
            return
        }
        const sorted: Array<PlayerRecord> = []
        for (const playerId of playerIds) {
            const player = this.players.find(item => item.id === playerId)
            if (player && sorted.indexOf(player) === -1) {
                sorted.push(player)
            }
        }
        for (const player of this.players) {
            if (sorted.indexOf(player) === -1) {
                sorted.push(player)
            }
        }
        this.players = sorted
        this.resetStrandsInternal()
        this.emitAll()
    }

    igniteStrands(): void {
        if (this.remote) {
            this.remoteActions?.ignite()
            return
        }
        if (!this.strands.ignited && this.players.length > 0) {
            this.strands.ignited = true
            this.strands.currentIndex = -1
            this.strandsNext()
        }
    }

    resetStrands(): void {
        if (this.remote) {
            this.remoteActions?.reset()
            return
        }
        this.resetStrandsInternal()
        this.emitAll()
    }

    resetRoster(): void {
        if (this.remote) {
            this.remoteActions?.resetRoster()
            return
        }
    }

    resetPlayerNumbers(): void {
        if (this.remote) {
            this.remoteActions?.resetPlayerNumbers()
            return
        }
        this.players.forEach((player, index) => {
            player.number = index + 1
        })
        this.nextPlayerNumber = this.players.length + 1
        this.emitAll()
    }

    setRemote(localPlayerId: string, actions: RemoteActions): void {
        this.remote = true
        this.localPlayerId = localPlayerId
        this.remoteActions = actions
        this.lastRemoteKey = ''
        this.remoteRun = null
        this.onlineIds = null
        if (this.remoteTimer !== null) {
            clearTimeout(this.remoteTimer)
            this.remoteTimer = null
        }
        this.players = []
    }

    clearRemote(): void {
        this.remote = false
        this.localPlayerId = null
        this.remoteActions = null
        this.remoteRun = null
        this.onlineIds = null
        this.lastRemoteKey = ''
        if (this.remoteTimer !== null) {
            clearTimeout(this.remoteTimer)
            this.remoteTimer = null
        }
        this.players = []
    }

    applyRemote(snapshot: RemoteSnapshot): void {
        if (!this.remote) {
            return
        }
        const key = JSON.stringify(snapshot)
        if (key === this.lastRemoteKey) {
            return
        }
        this.lastRemoteKey = key
        this.remoteRun = snapshot.run
        this.players = snapshot.players.map(player => ({
            id: player.id,
            number: player.number,
            strand: newStrandState(),
            blessing: newBlessingState()
        }))
        this.recomputeRemote()
    }

    private recomputeRemote(): void {
        if (!this.remote) {
            return
        }
        if (this.remoteTimer !== null) {
            clearTimeout(this.remoteTimer)
            this.remoteTimer = null
        }
        const now = Date.now()
        const size = this.players.length
        const run = this.remoteRun
        if (!run || size === 0) {
            for (const player of this.players) {
                player.strand = newStrandState()
                player.blessing = newBlessingState()
            }
            this.emitAll()
            return
        }
        let t = run.startedAt
        let nextEvent: number | null = null
        let allFinished = true
        const trackNext = (time: number) => {
            if (nextEvent === null || time < nextEvent) {
                nextEvent = time
            }
        }
        for (let i = 0; i < size; i++) {
            const duration = strandDuration(i, size)
            const igniteAt = t
            const endAt = t + duration
            t = endAt
            const player = this.players[i]
            if (now >= endAt) {
                player.strand = {ignited: true, finished: true, igniteTime: igniteAt, duration}
            } else if (now >= igniteAt) {
                player.strand = {ignited: true, finished: false, igniteTime: igniteAt, duration}
                trackNext(endAt)
                allFinished = false
            } else {
                player.strand = newStrandState()
                trackNext(igniteAt)
                allFinished = false
            }
        }
        if (allFinished) {
            const blessAt = t + FIRECRACKER_DURATION
            if (now >= blessAt) {
                for (const player of this.players) {
                    const textKey = run.id + ':' + player.id
                    let text = this.blessingTexts.get(textKey)
                    if (!text) {
                        text = BLESSINGS[Math.floor(Math.random() * BLESSINGS.length)]
                        this.blessingTexts.set(textKey, text)
                    }
                    player.blessing = {visible: true, content: text}
                }
            } else {
                trackNext(blessAt)
            }
        }
        this.emitAll()
        if (nextEvent !== null) {
            this.remoteTimer = window.setTimeout(() => this.recomputeRemote(), Math.max(0, nextEvent - now) + 5)
        }
    }

    subscribe(playerId: string, listener: GameDataListener): () => void {
        const player = this.players.find(item => item.id === playerId)
        if (!player) {
            return () => undefined
        }
        let set = this.listeners.get(playerId)
        if (!set) {
            set = new Set<GameDataListener>()
            this.listeners.set(playerId, set)
        }
        set.add(listener)
        listener(this.createGameData(player))
        return () => {
            set?.delete(listener)
        }
    }

    private resetStrandsInternal(): void {
        this.strands = {ignited: false, finished: false, currentIndex: -1}
        for (const player of this.players) {
            player.strand = newStrandState()
            player.blessing = newBlessingState()
        }
        if (this.strandTimer !== null) {
            clearTimeout(this.strandTimer)
            this.strandTimer = null
        }
        if (this.blessingTimer !== null) {
            clearTimeout(this.blessingTimer)
            this.blessingTimer = null
        }
    }

    private strandsNext(): void {
        if (!this.strands.ignited || this.strands.finished) {
            return
        }
        const size = this.players.length
        const index = this.strands.currentIndex
        const nextIndex = index + 1
        if (nextIndex < size) {
            if (index >= 0) {
                this.players[index].strand.finished = true
            }
            let duration: number
            if (size === 1) {
                duration = SINGLE_STRAND_DURATION
            } else if (nextIndex === 0) {
                duration = FIRST_STRAND_DURATION
            } else if (nextIndex === size - 1) {
                duration = LAST_STRAND_DURATION
            } else {
                duration = MIDDLE_STRAND_DURATION
            }
            const nextPlayer = this.players[nextIndex]
            nextPlayer.strand.ignited = true
            nextPlayer.strand.finished = false
            nextPlayer.strand.igniteTime = Date.now()
            nextPlayer.strand.duration = duration
            this.strands.currentIndex = nextIndex
            if (index >= 0) {
                this.emit(this.players[index].id)
            }
            this.emit(nextPlayer.id)
            if (this.strandTimer !== null) {
                clearTimeout(this.strandTimer)
            }
            this.strandTimer = window.setTimeout(() => this.strandsNext(), duration)
        } else {
            const lastPlayer = this.players[index]
            lastPlayer.strand.finished = true
            this.strands.finished = true
            this.emit(lastPlayer.id)
            if (this.blessingTimer !== null) {
                clearTimeout(this.blessingTimer)
            }
            this.blessingTimer = window.setTimeout(() => this.showBlessings(), FIRECRACKER_DURATION)
        }
    }

    private showBlessings(): void {
        for (const player of this.players) {
            const blessing = BLESSINGS[Math.floor(Math.random() * BLESSINGS.length)]
            player.blessing = {visible: true, content: blessing}
        }
        this.emitAll()
    }

    private emitAll(): void {
        for (const player of this.players) {
            this.emit(player.id)
        }
    }

    private emit(playerId: string): void {
        const player = this.players.find(item => item.id === playerId)
        if (!player) {
            return
        }
        const data = this.createGameData(player)
        const set = this.listeners.get(playerId)
        if (set) {
            for (const listener of Array.from(set)) {
                listener(data)
            }
        }
    }

    private createGameData(player: PlayerRecord): PlayerGameData {
        const index = this.players.indexOf(player)
        let strandType: StrandType
        if (this.players.length === 1) {
            strandType = 'single'
        } else if (index === 0) {
            strandType = 'first'
        } else if (index === this.players.length - 1) {
            strandType = 'last'
        } else {
            strandType = 'middle'
        }
        return {
            timeStamp: Date.now(),
            player: {
                id: player.id,
                number: player.number,
                connected: this.isConnected(player.id)
            },
            strandType,
            strandStatus: {
                ignited: player.strand.ignited,
                finished: player.strand.finished,
                igniteTime: player.strand.igniteTime ?? 0,
                duration: player.strand.duration ?? 0
            },
            blessing: {
                visible: player.blessing.visible,
                content: player.blessing.content
            }
        }
    }
}

const roomEngine = new RoomEngine()

export {
    roomEngine
}

export type {
    RemoteActions,
    RemoteSnapshot
}
