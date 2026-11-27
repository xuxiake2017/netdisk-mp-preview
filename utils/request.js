import CONFIG, { getToken } from '../conf/index';
import GlobalStore from '../stores/GlobalStore';
import Toast from '../common/behaviors/Toast';
const {
  BASE_API,
} = CONFIG

const handleAuthExpired = () => {
  if (GlobalStore.data.isAuth !== false) {
    Toast.error('登录失效')
  }
  GlobalStore.data.isAuth = false
  GlobalStore.update()
}

const request = async (url, method, data = {}, options = {}) => {

  const token = await getToken()
  const requestParams = {
    header: {
      'content-type': 'application/x-www-form-urlencoded',
      'X-Token': token
    },
    timeout: 60000,
    dataType: 'json'
  }
  url = `${BASE_API}/${url}`
  return new Promise((resolve, reject) => {
    const requestParams_ = Object.assign({}, requestParams, {
      url,
      data,
      ...options,
      method: method.toUpperCase(),
      success: (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject({
            code: res.statusCode,
            msg: `请求失败（${res.statusCode}）`,
          })
          return
        }
        if (!res.data) {
          reject({ msg: '服务端返回了空响应' })
          return
        }
        if (res.data.code === 20000) {
          resolve(res.data)
        } else if (res.data.code === 41000) {
          handleAuthExpired()
          reject(res.data)
        } else {
          reject(res.data)
        }
      },
      fail: (res) => {
        reject(res)
      },
    })
    wx.request(requestParams_)
  })
}
export const get = (url, data, options) => {
  return request(url, 'get', data, options)
}
export const post = (url, data, options) => {
  return request(url, 'post', data, options)
}
export const postJSON = async (url, data) => {
  const token = await getToken()
  return request(url, 'post', data, {
    header: {
      'content-type': 'application/json',
      'X-Token': token
    }
  })
}

export const uploadFile = async (url, options = {}) => {
  const token = await getToken()
  const {
    header = {},
    onTask,
    ...uploadOptions
  } = options

  return new Promise((resolve, reject) => {
    const task = wx.uploadFile({
      timeout: 60000,
      ...uploadOptions,
      url,
      header: {
        ...header,
        'X-Token': token,
      },
      success: (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject({
            code: res.statusCode,
            msg: `上传失败（${res.statusCode}）`,
          })
          return
        }

        let result
        try {
          result = typeof res.data === 'string' ? JSON.parse(res.data) : res.data
        } catch (error) {
          reject({ msg: '服务端返回格式异常', cause: error })
          return
        }

        if (!result) {
          reject({ msg: '服务端返回了空响应' })
        } else if (result.code === 20000) {
          resolve(result)
        } else if (result.code === 41000) {
          handleAuthExpired()
          reject({
            ...result,
            handled: true,
          })
        } else {
          reject(result)
        }
      },
      fail: (error) => {
        reject({
          ...error,
          msg: error.errMsg || '文件上传失败',
        })
      },
    })

    if (typeof onTask === 'function') {
      onTask(task)
    }
  })
}
export default request
