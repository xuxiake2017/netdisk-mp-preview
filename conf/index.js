import env from './wx-env';

const BASE_API_MAP = {
  develop: 'http://192.168.5.189:8282/netdisk',
  trial: 'http://192.168.5.189:8282/netdisk',
  release: 'http://192.168.5.189:8282/netdisk',
}

const CONFIG = {
  BASE_API: BASE_API_MAP[env],
  token: '',
  appid: 'wx14b170f0e0445918',
  version: 'v2.2.0'
}
export const getToken = () => {
  if (CONFIG.token) {
    return Promise.resolve(CONFIG.token)
  }
  return new Promise((resolve) => {
    wx.getStorage({
      key: 'X-Token',
      success: (res) => {
        CONFIG.token = res.data || ''
        resolve(CONFIG.token)
      },
      fail: () => resolve(''),
    })
  })
}

export const setToken = (token) => {
  return new Promise((resolve, reject) => {
    CONFIG.token = token
    wx.setStorage({
      key: "X-Token",
      data: token,
      success: resolve,
      fail: reject,
    })
  })
  
}

export const rect = wx.getMenuButtonBoundingClientRect()
export const device = wx.getSystemInfoSync()

export default CONFIG
