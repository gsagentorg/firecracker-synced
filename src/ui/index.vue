<template>
  <ui-menu @player-manage-click="showPlayersManageDialog = true" @click="onMenuClick"/>
  <div class="sync-bar" v-if="syncAvailable">
    <template v-if="syncStatus === 'anonymous' || syncStatus === 'error'">
      <el-button size="small" @click="onSyncLogin">登录同步</el-button>
      <span class="sync-error" v-if="syncError">{{ syncError }}</span>
    </template>
    <template v-else-if="syncStatus === 'ready'">
      <el-tag size="small" type="success">同步中</el-tag>
      <el-button size="small" @click="onSyncLogout">退出</el-button>
    </template>
    <el-tag v-else size="small">同步连接中…</el-tag>
  </div>
  <transition name="blessing-container">
    <div class="blessing-container" v-if="playerGameData && playerGameData.blessing.visible">
      <div>
        <div class="blessing">{{ playerGameData ? playerGameData.blessing.content : '' }}</div>
      </div>
    </div>
  </transition>
  <el-dialog title="玩家管理" append-to-body v-model="showPlayersManageDialog" style="width: 500px;max-width: 100%"
             destroy-on-close>
    <players-manage/>
  </el-dialog>
  <el-dialog title="自定义鞭炮" append-to-body v-model="showCustomFirecrackerDialog"
             style="width: 760px; max-width: 100%" destroy-on-close>
    <custom-firecracker/>
  </el-dialog>
  <el-dialog title="分享" append-to-body style="width: 300px; max-width: 100%" v-model="showShareDialog">
    <share/>
  </el-dialog>
  <el-dialog title="连接已断开" append-to-body style="width: 300px; max-width: 100%" v-model="showReconnectDialog"
             :show-close="false" :close-on-click-modal="false" :close-on-press-escape="false">
    <el-button @click="reconnect">重新连接</el-button>
  </el-dialog>
  <el-dialog title="登陆" append-to-body style="width: 300px; max-width: 100%" v-model="showLoginDialog"
             :close-on-click-modal="false" :close-on-press-escape="false">
    <login/>
  </el-dialog>
</template>

<script setup lang="ts">
import {ref, watch} from 'vue'
import {storeToRefs} from 'pinia'
import {ElLoading} from 'element-plus'
import uiMenu from './menu.vue'
import PlayersManage from './players-manage.vue'
import CustomFirecracker from './custom-firecracker.vue'
import Share from './share.vue'
import Login from './login.vue'
import useAuthenticationStore from '../store/authentication.ts'
import useRoomStore from '../store/room.ts'
import {resetStrands as apiResetStrands} from '../api/room.ts'
import {syncStatus, syncError, syncConfigured, loginSync, logoutSync} from '../static/sync.ts'
import LoadingController from '../utils/loading-controller.ts'
import firecrackerBoomAudio from '../assets/firecracker-boom-normal.mp3'

const authenticationStore = useAuthenticationStore()
const {authenticated} = storeToRefs(authenticationStore)
const roomStore = useRoomStore()
const {connectionStatus, playerGameData} = storeToRefs(roomStore)

const syncAvailable = syncConfigured()

const onSyncLogin = () => {
  void loginSync()
}

const onSyncLogout = () => {
  void logoutSync()
}

const showPlayersManageDialog = ref(false)
const showCustomFirecrackerDialog = ref(false)
const showShareDialog = ref(false)
const showReconnectDialog = ref(false)
const showLoginDialog = ref(false)

const testAudioPlayer = new Audio()
testAudioPlayer.src = firecrackerBoomAudio

const onMenuClick = (name: string) => {
  switch (name) {
    case 'audioTest':
      testAudioPlayer.currentTime = 0
      testAudioPlayer.play()
      break
    case 'playerManage':
      showPlayersManageDialog.value = true
      break
    case 'resetStrands':
      apiResetStrands()
      break
    case 'share':
      showShareDialog.value = true
      break
    case 'customFirecracker':
      showCustomFirecrackerDialog.value = true
  }
}

const reconnect = () => {
  roomStore.connect()
}

watch(connectionStatus, (value) => {
  if (value === 'unconnected') {
    showPlayersManageDialog.value = false
    showCustomFirecrackerDialog.value = false
    showShareDialog.value = false
    showReconnectDialog.value = authenticated.value;
  } else if (value === 'connected') {
    showReconnectDialog.value = false
  }
})

watch(authenticated, (value) => {
  if (value) {
    showLoginDialog.value = false
  } else {
    showPlayersManageDialog.value = false
    showShareDialog.value = false
    showReconnectDialog.value = false
    showLoginDialog.value = true
  }
})

let elLoading: { close: () => void } | null = null
const loadingController = new LoadingController(500)
const loading = loadingController.getLoading()
loadingController.when(() => connectionStatus.value === 'connecting')
watch(loading, (value) => {
  if (value) {
    if (elLoading === null) {
      elLoading = ElLoading.service({
        text: '正在连接'
      })
    }
  } else {
    if (elLoading !== null) {
      elLoading.close()
      elLoading = null
    }
  }
}, {
  immediate: true
})
</script>

<style scoped>
.blessing-container {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 1;
  display: flex;
  width: 100%;
  height: 100%;
  flex-flow: row nowrap;
  justify-content: center;
  align-content: flex-start;
  align-items: flex-start;
  overflow: auto;
}

.blessing-container > div {
  padding: 50px 15px;
}

.blessing {
  padding: 20px;
  max-width: 300px;
  background-color: #d42727;
  color: black;
  font-size: 25px;
  text-align: left;
  word-wrap: break-word;
  user-select: none;
}

.blessing-container-enter-active,
.blessing-container-leave-active {
  transition: all 0.5s;
}

.blessing-container-enter-to,
.blessing-container-leave-from {
  top: 0;
  opacity: 1;
}

.blessing-container-enter-from,
.blessing-container-leave-to {
  top: -100px;
  opacity: 0;
}

.sync-bar {
  position: fixed;
  left: 12px;
  bottom: 12px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 8px;
}

.sync-error {
  font-size: 12px;
  color: #d42727;
  max-width: 240px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
