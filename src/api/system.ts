import {HttpResponseBody} from '../model.ts'

// 纯静态站点没有后端：分享对话框只展示当前页面地址。
const shutdown = () => {
    return Promise.resolve({
        data: {
            code: 0,
            message: null,
            data: undefined
        } as HttpResponseBody<void>
    })
}

const getUrls = () => {
    return Promise.resolve({
        data: {
            code: 0,
            message: null,
            data: []
        } as HttpResponseBody<Array<string>>
    })
}

export {
    shutdown,
    getUrls
}
