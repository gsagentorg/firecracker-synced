import {defineConfig} from 'vite'
import vue from '@vitejs/plugin-vue'

// 纯静态站点：资源使用相对路径，可部署在任意子路径（如 GitHub Pages 的项目页）。
export default defineConfig({
    base: './',
    plugins: [vue()]
})
