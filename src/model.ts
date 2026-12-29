type StrandType = 'none' | 'single' | 'middle' | 'first' | 'last'

interface PlayerDto {
    id: string,
    number: number,
    connected: boolean
}

interface FirecrackerDefinition {
    id: string
    name: string
    /** 外观图片：自定义鞭炮为 data URL（可为空，回退到传统鞭炮贴图），内置预设为打包资源 URL */
    image: string
    /** 体积，单位 cm³ */
    volume: number
    /** 密度，单位 g/cm³ */
    density: number
    /** TNT 当量，单位 kg */
    tntEquivalent: number
    /** 是否为内置预设（预设不可编辑/删除） */
    builtin?: boolean
}

interface StrandStatusDto {
    ignited: boolean
    finished: boolean
    igniteTime: number
    duration: number
}

interface BlessingDto {
    visible: boolean
    content: string
}

interface PlayerGameData {
    timeStamp: number
    player: PlayerDto
    strandType: StrandType
    strandStatus: StrandStatusDto
    blessing: BlessingDto
}

interface HttpResponseBody<T> {
    code: number,
    message: string | null
    data: T
}

type SocketServerSendDataPackType = 'playerGameData'

interface SocketServerSendPack<T> {
    type: SocketServerSendDataPackType,
    data: T
}

interface SocketServerSendPlayerGameDataPack extends SocketServerSendPack<PlayerGameData> {
    type: 'playerGameData'
}

export type {
    StrandType,
    PlayerDto,
    FirecrackerDefinition,
    StrandStatusDto,
    PlayerGameData,
    HttpResponseBody,
    SocketServerSendPack,
    SocketServerSendPlayerGameDataPack
}
