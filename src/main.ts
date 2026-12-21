import {createApp} from 'vue'
import App from './App.vue'
import pinia from './store'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import useRoomStore from './store/room.ts'
import {initSync} from './static/sync.ts'

createApp(App).use(pinia).use(ElementPlus).mount('#app')

const roomStore = useRoomStore(pinia)
// 先初始化 slotsync（若已配置并已登录，会先拿到共享房间快照），再连接本地/远端房间。
initSync().finally(() => roomStore.connect())
