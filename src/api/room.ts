import EventDispatcher from '../utils/event-dispatcher.ts'
import {
    HttpResponseBody,
    PlayerGameData
} from '../model.ts'
import {roomEngine} from '../static/room-engine.ts'

const ok = <T>(data: T) => ({
    data: {
        code: 0,
        message: null,
        data
    } as HttpResponseBody<T>
})

const join = (playerId: string | null, _cancelToken?: unknown) => {
    return Promise.resolve(ok(roomEngine.join(playerId)))
}

const getPlayers = () => {
    return Promise.resolve(ok(roomEngine.getPlayers()))
}

const removePlayer = (playerId: string) => {
    roomEngine.removePlayer(playerId)
    return Promise.resolve(ok<void>(undefined))
}

const sortPlayers = (playerIds: Array<string>) => {
    roomEngine.sortPlayers(playerIds)
    return Promise.resolve(ok<void>(undefined))
}

const resetPlayerNumbers = () => {
    roomEngine.resetPlayerNumbers()
    return Promise.resolve(ok<void>(undefined))
}

const igniteStrands = () => {
    roomEngine.igniteStrands()
    return Promise.resolve(ok<void>(undefined))
}

const resetStrands = () => {
    roomEngine.resetStrands()
    return Promise.resolve(ok<void>(undefined))
}

const resetRoster = () => {
    roomEngine.resetRoster()
    return Promise.resolve(ok<void>(undefined))
}

type SocketStatus = 'initial' | 'connecting' | 'connected' | 'disconnecting' | 'disconnected'

/**
 * 用浏览器内订阅代替原来的 WebSocket。接口保持与旧实现一致，
 * 这样 store/room.ts 无需改动。
 */
class Socket {
    private props: { playerId: string }
    private status: SocketStatus
    private unsubscribe: (() => void) | null
    private statusChangeEventDispatcher: EventDispatcher<SocketStatus>
    private receiveGameDataEventDispatcher: EventDispatcher<PlayerGameData>

    constructor(playerId: string) {
        this.props = {
            playerId
        }
        this.status = 'initial'
        this.unsubscribe = null
        this.statusChangeEventDispatcher = new EventDispatcher<SocketStatus>()
        this.receiveGameDataEventDispatcher = new EventDispatcher<PlayerGameData>()
    }

    connect() {
        if (this.status === 'initial') {
            this.status = 'connecting'
            this.statusChangeEventDispatcher.dispatchEvent(this.status)
            this.status = 'connected'
            this.statusChangeEventDispatcher.dispatchEvent(this.status)
            this.unsubscribe = roomEngine.subscribe(this.props.playerId, (data) => {
                if (this.status === 'connected') {
                    this.receiveGameDataEventDispatcher.dispatchEvent(data)
                }
            })
        }
    }

    disconnect() {
        if (this.status === 'connecting' || this.status === 'connected') {
            this.status = 'disconnecting'
            this.statusChangeEventDispatcher.dispatchEvent(this.status)
            this.unsubscribe?.()
            this.unsubscribe = null
            this.status = 'disconnected'
            this.statusChangeEventDispatcher.dispatchEvent(this.status)
        }
    }

    addStatusChangeEventListener(listener: (e: SocketStatus) => void) {
        this.statusChangeEventDispatcher.addListener(listener)
    }

    removeStatusChangeListener(listener: (e: SocketStatus) => void) {
        this.statusChangeEventDispatcher.removeListener(listener)
    }

    addReceivePlayerGameDataListener(listener: (e: PlayerGameData) => void) {
        this.receiveGameDataEventDispatcher.addListener(listener)
    }

    removeReceivePlayerGameDataListener(listener: (e: PlayerGameData) => void) {
        this.receiveGameDataEventDispatcher.removeListener(listener)
    }

    getStatus(): SocketStatus {
        return this.status
    }
}

export {
    join,
    getPlayers,
    removePlayer,
    sortPlayers,
    resetPlayerNumbers,
    igniteStrands,
    resetStrands,
    resetRoster,
    Socket
}

export type {
    SocketStatus
}
