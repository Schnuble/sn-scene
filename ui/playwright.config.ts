import {defineConfig} from '@playwright/test'

export default defineConfig({
  testDir:'./tests',
  workers:1,
  use:{
    channel:process.env.UI_BROWSER || (process.platform==='win32'?'msedge':'chromium'),
    viewport:{width:1600,height:900},
    actionTimeout:3500,
  },
})
