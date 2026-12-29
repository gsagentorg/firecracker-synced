<template>
  <div class="custom-firecracker">
    <el-alert v-if="storageError" :title="storageError" type="warning" :closable="false" show-icon class="storage-alert"/>
    <p class="lead">选择要点燃的东西。体积决定显示大小，密度参与质量估算，TNT 当量决定爆炸粒子强度与音量。配置只保存在当前浏览器。</p>

    <div v-if="!formVisible" class="cards">
      <div class="card" :class="{'is-active': activeId === CLASSIC_FIRECRACKER_ID}" role="button" tabindex="0"
           @click="customStore.selectDefinition(CLASSIC_FIRECRACKER_ID)"
           @keydown.enter="customStore.selectDefinition(CLASSIC_FIRECRACKER_ID)"
           @keydown.space.prevent="customStore.selectDefinition(CLASSIC_FIRECRACKER_ID)">
        <img class="card-image" :src="classicImage" alt="传统鞭炮">
        <div class="card-info">
          <div class="card-title">
            <strong>传统鞭炮</strong>
            <el-tag size="small" type="info">默认</el-tag>
          </div>
          <div class="card-meta">经典外观 · 固定尺寸</div>
        </div>
        <el-tag v-if="activeId === CLASSIC_FIRECRACKER_ID" size="small" type="success" effect="dark">使用中</el-tag>
      </div>

      <div v-for="definition in allDefinitions" :key="definition.id" class="card"
           :class="{'is-active': activeId === definition.id}" role="button" tabindex="0"
           @click="customStore.selectDefinition(definition.id)"
           @keydown.enter="customStore.selectDefinition(definition.id)"
           @keydown.space.prevent="customStore.selectDefinition(definition.id)">
        <img class="card-image" :src="definition.image || classicImage" :alt="definition.name">
        <div class="card-info">
          <div class="card-title">
            <strong>{{ definition.name }}</strong>
            <el-tag v-if="definition.builtin" size="small" type="info">预设</el-tag>
          </div>
          <div class="card-meta">体积 {{ formatMetric(definition.volume) }} cm³ · 密度 {{ formatMetric(definition.density) }} g/cm³</div>
          <div class="card-meta">
            TNT {{ formatMetric(definition.tntEquivalent) }} kg · 质量 ≈ {{ formatMetric(firecrackerMassKg(definition.volume, definition.density)) }} kg
            · 尺寸 ×{{ formatMetric(firecrackerScale(definition.volume)) }} · 爆炸 ×{{ formatMetric(firecrackerIntensity(definition.tntEquivalent)) }}
          </div>
        </div>
        <div class="card-side">
          <el-tag v-if="activeId === definition.id" size="small" type="success" effect="dark">使用中</el-tag>
          <div v-if="!definition.builtin" class="card-actions">
            <el-button text size="small" :icon="EditIcon" @click.stop="startEdit(definition)">编辑</el-button>
            <el-button text size="small" type="danger" :icon="DeleteIcon" @click.stop="deleteDefinition(definition)">删除</el-button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="!formVisible" class="toolbar">
      <el-button type="primary" :icon="PlusIcon" @click="startCreate">新建自定义鞭炮</el-button>
      <span class="hint">内置 C4 与煤气罐可直接使用；自定义条目可编辑、删除。</span>
    </div>

    <div v-else class="form-panel">
      <h4>{{ editingId ? '编辑自定义鞭炮' : '新建自定义鞭炮' }}</h4>
      <el-form label-position="top" @submit.prevent>
        <el-form-item label="名称">
          <el-input v-model="form.name" maxlength="24" show-word-limit placeholder="例如：C4、煤气罐、一箱摔炮"/>
        </el-form-item>
        <el-form-item label="外观图片">
          <div class="upload">
            <img class="preview" :src="form.image || classicImage" alt="外观预览">
            <div class="upload-actions">
              <input ref="fileInput" class="file-input" type="file"
                     accept="image/png,image/jpeg,image/webp,image/gif" @change="onFileChange">
              <div class="upload-buttons">
                <el-button :icon="UploadIcon" @click="pickFile">选择图片</el-button>
                <el-button v-if="form.image" @click="form.image = ''">使用默认贴图</el-button>
              </div>
              <div class="hint">不选则使用传统鞭炮贴图。图片会居中裁成方形并压缩到 256px，只保存在本地。</div>
            </div>
          </div>
        </el-form-item>
        <div class="numbers">
          <el-form-item label="体积 (cm³)">
            <el-input-number v-model="form.volume" :min="FIRECRACKER_LIMITS.volume.min"
                             :max="FIRECRACKER_LIMITS.volume.max" :step="100" controls-position="right"/>
          </el-form-item>
          <el-form-item label="密度 (g/cm³)">
            <el-input-number v-model="form.density" :min="FIRECRACKER_LIMITS.density.min"
                             :max="FIRECRACKER_LIMITS.density.max" :step="0.1" :precision="2"
                             controls-position="right"/>
          </el-form-item>
          <el-form-item label="TNT 当量 (kg)">
            <el-input-number v-model="form.tntEquivalent" :min="FIRECRACKER_LIMITS.tntEquivalent.min"
                             :max="FIRECRACKER_LIMITS.tntEquivalent.max" :step="1"
                             controls-position="right"/>
          </el-form-item>
        </div>
        <div class="derived">
          质量 ≈ {{ formatMetric(firecrackerMassKg(form.volume, form.density)) }} kg ·
          显示尺寸 ×{{ formatMetric(firecrackerScale(form.volume)) }} ·
          爆炸强度 ×{{ formatMetric(firecrackerIntensity(form.tntEquivalent)) }}
        </div>
        <div class="form-footer">
          <el-button @click="cancelForm">取消</el-button>
          <el-button type="primary" @click="saveForm">{{ editingId ? '保存修改' : '创建并选中' }}</el-button>
        </div>
      </el-form>
    </div>
  </div>
</template>

<script setup lang="ts">
import {reactive, ref} from 'vue'
import {storeToRefs} from 'pinia'
import {ElMessage, ElMessageBox} from 'element-plus'
import {
  Plus as PlusIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Upload as UploadIcon
} from '@element-plus/icons-vue'
import useCustomFirecrackerStore, {CLASSIC_FIRECRACKER_ID} from '../store/custom-firecracker.ts'
import type {FirecrackerDefinition} from '../model.ts'
import {
  FIRECRACKER_LIMITS,
  firecrackerIntensity,
  firecrackerMassKg,
  firecrackerScale,
  formatMetric,
  validateCustomFirecrackerDraft,
  type CustomFirecrackerDraft
} from '../utils/custom-firecracker.ts'
import classicImage from '../assets/firecracker-body.svg'

const MAX_IMAGE_FILE_SIZE = 8 * 1024 * 1024
const PREVIEW_SIZE = 256

const customStore = useCustomFirecrackerStore()
const {allDefinitions, activeId, storageError} = storeToRefs(customStore)

const formVisible = ref(false)
const editingId = ref<string | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const form = reactive<CustomFirecrackerDraft>({
  name: '',
  image: '',
  volume: 1000,
  density: 1.6,
  tntEquivalent: 1
})

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('图片加载失败，请换一张试试'))
    image.src = src
  })
}

async function fileToSquareDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await loadImageElement(objectUrl)
    const canvas = document.createElement('canvas')
    canvas.width = PREVIEW_SIZE
    canvas.height = PREVIEW_SIZE
    const context = canvas.getContext('2d')
    if (!context) {
      throw new Error('当前浏览器不支持图片处理')
    }
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    const side = Math.min(image.naturalWidth, image.naturalHeight)
    const sx = (image.naturalWidth - side) / 2
    const sy = (image.naturalHeight - side) / 2
    context.drawImage(image, sx, sy, side, side, 0, 0, PREVIEW_SIZE, PREVIEW_SIZE)
    let dataUrl = canvas.toDataURL('image/webp', 0.85)
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/png')
    }
    return dataUrl
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

function startCreate() {
  editingId.value = null
  Object.assign(form, {
    name: '',
    image: '',
    volume: 1000,
    density: 1.6,
    tntEquivalent: 1
  })
  formVisible.value = true
}

function startEdit(definition: FirecrackerDefinition) {
  editingId.value = definition.id
  Object.assign(form, {
    name: definition.name,
    image: definition.image.startsWith('data:') ? definition.image : '',
    volume: definition.volume,
    density: definition.density,
    tntEquivalent: definition.tntEquivalent
  })
  formVisible.value = true
}

function cancelForm() {
  editingId.value = null
  formVisible.value = false
}

function pickFile() {
  fileInput.value?.click()
}

async function onFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    return
  }
  if (!file.type.startsWith('image/')) {
    ElMessage.warning('请选择图片文件（PNG / JPEG / WebP / GIF）')
    return
  }
  if (file.size > MAX_IMAGE_FILE_SIZE) {
    ElMessage.warning('图片不能超过 8MB')
    return
  }
  try {
    form.image = await fileToSquareDataUrl(file)
    ElMessage.success('图片已处理为 256×256 贴图')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '图片处理失败')
  }
}

function saveForm() {
  const draft: CustomFirecrackerDraft = {
    name: form.name,
    image: form.image,
    volume: form.volume,
    density: form.density,
    tntEquivalent: form.tntEquivalent
  }
  const validation = validateCustomFirecrackerDraft(draft)
  if (!validation.valid) {
    ElMessage.warning(validation.message || '请检查输入')
    return
  }
  try {
    if (editingId.value) {
      customStore.updateDefinition(editingId.value, draft)
      ElMessage.success('已保存修改')
    } else {
      const created = customStore.addDefinition(draft)
      customStore.selectDefinition(created.id)
      ElMessage.success('已创建并切换为当前鞭炮')
    }
    cancelForm()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  }
}

async function deleteDefinition(definition: FirecrackerDefinition) {
  try {
    await ElMessageBox.confirm(`确定删除「${definition.name}」吗？`, '删除自定义鞭炮', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning'
    })
  } catch {
    return
  }
  customStore.removeDefinition(definition.id)
  if (editingId.value === definition.id) {
    cancelForm()
  }
  ElMessage.success('已删除')
}
</script>

<style scoped>
.custom-firecracker {
  color: var(--el-text-color-primary);
}

.lead {
  margin: 0 0 12px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}

.storage-alert {
  margin-bottom: 12px;
}

.cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 340px;
  overflow-y: auto;
  padding-right: 2px;
}

.card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color);
  border-radius: 10px;
  background: var(--el-fill-color-blank);
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s;
}

.card:hover {
  border-color: var(--el-color-primary-light-5);
  box-shadow: 0 2px 10px rgb(0 0 0 / 6%);
}

.card:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 1px;
}

.card.is-active {
  border-color: var(--el-color-success);
  background: var(--el-color-success-light-9);
}

.card-image {
  width: 56px;
  height: 56px;
  flex: none;
  object-fit: contain;
  border-radius: 8px;
  background: #fff;
  border: 1px solid var(--el-border-color-lighter);
}

.card-info {
  flex: 1;
  min-width: 0;
}

.card-title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 14px;
}

.card-meta {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
  word-break: break-word;
}

.card-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex: none;
}

.card-actions {
  display: flex;
  gap: 2px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
}

.hint {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.form-panel {
  margin-top: 14px;
  padding: 14px 16px 12px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 10px;
  background: var(--el-fill-color-light);
}

.form-panel h4 {
  margin: 0 0 10px;
  font-size: 14px;
}

.upload {
  display: flex;
  gap: 12px;
  width: 100%;
}

.preview {
  width: 72px;
  height: 72px;
  flex: none;
  object-fit: contain;
  padding: 4px;
  border: 1px solid var(--el-border-color);
  border-radius: 8px;
  background: #fff;
}

.upload-actions {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.upload-buttons {
  display: flex;
  gap: 8px;
}

.file-input {
  display: none;
}

.numbers {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.numbers :deep(.el-input-number) {
  width: 100%;
}

.derived {
  margin: 2px 0 12px;
  padding: 8px 10px;
  border-radius: 6px;
  background: var(--el-fill-color);
  color: var(--el-text-color-regular);
  font-size: 12px;
  line-height: 1.6;
}

.form-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 560px) {
  .numbers {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .card {
    flex-wrap: wrap;
  }

  .card-side {
    flex-direction: row;
    align-items: center;
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
