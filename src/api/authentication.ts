import {HttpResponseBody} from '../model.ts'

// 纯静态站点没有登录后端，保留接口以兼容原 UI 流程。
const login = (_username: string, _password: string) => {
    return Promise.resolve({
        data: {
            code: 0,
            message: null,
            data: undefined
        } as HttpResponseBody<void>
    })
}

const logout = () => {
    return Promise.resolve({
        data: {
            code: 0,
            message: null,
            data: undefined
        } as HttpResponseBody<void>
    })
}

export {
    login,
    logout
}
