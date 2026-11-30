import {
  LoginAndRegister,
  GetCaptcha,
  VerifyCaptcha,
  SendSMSCaptcha,
} from '../../api/user';
import commonBehaviors from '../../common/behaviors/commonBehaviors';
import {
  makeSign,
} from '../../utils/encryptUtil';
import CONFIG, { setToken } from '../../conf/index';
import test from '../../utils/test';
import GlobalStore from '../../stores/GlobalStore'

const { appid } = CONFIG
const {
  code,
  mobile,
} = test
Component({ // 使用 Component 构造器构造页面

  behaviors: [
    commonBehaviors
  ],
  /**
   * 页面的初始数据
   */
  data: {
    // 微信获取的用户信息
    userInfo: {},
    // 对话框标题
    dialogTitle: '输入验证码',
    // 对话框是否显示
    dialogShow: false,
    // 验证图形验证码参数
    verifyCaptcha: {
      uuid: '',
      captchaBASE64: '',
    },
    // 图形验证码是否验证通过
    verifyPass: false,
    // 发送短信展示倒计时
    showCountDown: false,
    // 倒计时
    countDownTime: 60,
    // 图形验证码
    captcha: '',
    // 短信验证码
    smsCaptcha: '',
    // 电话号码
    phone: '',
    loginAndRegisterParam: {
      uuid: ''
    },
    timer: null,
    loginLoading: false,
    captchaLoading: false,
    captchaVerifying: false,
  },

  methods: {
    onUnload () {
      if (this.data.timer) {
        clearInterval(this.data.timer)
      }
    },

    // 登录注册
    login () {
      if (this.data.loginLoading) {
        return
      }
      if (!this.data.phone) {
        this.$toast('请输入手机号码！')
        return
      }
      if (!this.data.smsCaptcha) {
        this.$toast('请输入短信验证码！')
        return
      }
      if (!mobile(this.data.phone)) {
        this.$toast('请输入正确的手机号码！')
        return
      }
      if (!code(this.data.smsCaptcha, 4)) {
        this.$toast('短信验证码为4位数字！')
        return
      }
      this.setData({
        loginLoading: true,
      })
      if (Object.keys(this.data.userInfo).length === 0) {
        wx.getUserProfile({
          desc: '用于完善用户信息', // 声明获取用户个人信息后的用途，后续会展示在弹窗中，请谨慎填写
          success: (res) => {
            this.setData({
              userInfo: {
                ...res.userInfo,
              },
            })
            this.loginAndRegister()
          },
          fail: (err) => {
            this.setData({
              loginLoading: false,
            })
            this.$toast('您拒绝了授权')
          }
        })
      } else {
        this.loginAndRegister()
      }
    },
    loginAndRegister () {
      wx.login({
        success: async (res) => {
          if (res.code) {
            const params = {
              code: res.code,
              uuid: this.data.loginAndRegisterParam.uuid,
              smsCaptcha: this.data.smsCaptcha,
              phone: this.data.phone,
              wechatUserInfo: this.data.userInfo
            }
            try {
              const res = await LoginAndRegister(params)
              this.$toast.success(res.msg)
              if (this.data.timer) {
                clearInterval(this.data.timer)
              }
              await setToken(res.data)
              GlobalStore.loginSuccess()
              setTimeout(() => {
                wx.reLaunch({
                  url: '/pages/IndexPage/IndexPage',
                  fail: (error) => {
                    this.setData({
                      loginLoading: false,
                    })
                    this.$toast(error.errMsg || '页面跳转失败！')
                  },
                })
              }, 500)
            } catch (error) {
              this.setData({
                loginLoading: false,
              })
              this.$toast(error.msg || '登录失败！')
            }
          } else {
            this.setData({
              loginLoading: false,
            })
            this.$toast('登录失败！' + res.errMsg)
          }
        },
        fail: (error) => {
          this.setData({
            loginLoading: false,
          })
          this.$toast(error.errMsg || '登录失败！')
        },
      })
    },
    // 获取验证码
    async getCaptcha () {
      if (!this.data.phone) {
        this.$toast('请输入手机号码！')
        return
      }
      if (!mobile(this.data.phone)) {
        this.$toast('请输入正确的手机号码！')
        return
      }
      if (this.data.showCountDown) {
        return
      }
      if (this.data.captchaLoading) {
        return
      }
      const params = {
        uuid: this.data.verifyCaptcha.uuid
      }
      this.setData({
        captchaLoading: true,
      })
      try {
        await this.$showLoading()
        const res = await GetCaptcha(params)
        this.setData({
          verifyCaptcha: res.data,
          dialogShow: true
        })
      } catch (error) {
        this.$toast(error.msg || error.errMsg || '验证码获取失败！')
      } finally {
        this.$hideLoading()
        this.setData({
          captchaLoading: false,
        })
      }
    },
    // 验证验证码
    async verifyCaptcha () {
      if (this.data.captchaVerifying) {
        return
      }
      const params = {
        uuid: this.data.verifyCaptcha.uuid,
        captcha: this.data.captcha
      }
      this.setData({
        captchaVerifying: true,
      })
      try {
        await VerifyCaptcha(params)
        await this.sendSMSCaptcha()
        this.startCountDown()
        this.setData({
          dialogShow: false,
          showCountDown: true,
          verifyPass: true,
          countDownTime: 60
        })
      } catch (error) {
        this.$toast(error.msg || error.errMsg || '验证码校验失败！')
        setTimeout(() => {
          this.getCaptcha()
        }, 500)
      } finally {
        this.setData({
          captchaVerifying: false,
        })
      }
    },
    onDialogConfirm () {
      this.verifyCaptcha()
    },
    onDialogCancel () {
      this.setData({
        dialogShow: false,
      })
    },
    onDialogClose () {},
    clearInput () {
      this.setData({
        captcha: ''
      })
    },
    // 开始倒计时
    startCountDown () {
      if (this.data.timer) {
        clearInterval(this.data.timer)
      }
      const timer = setInterval(() => {
        if (this.data.countDownTime <= 1) {
          clearInterval(timer)
          this.setData({
            showCountDown: false,
            countDownTime: 60,
            timer: null,
          })
        } else {
          const time = this.data.countDownTime - 1
          this.setData({
            countDownTime: time
          })
        }
      }, 1000)
      this.setData({
        timer
      })
    },
    // 发送短信验证码
    async sendSMSCaptcha () {
      const params = {
        _appid: appid,
        _sign: '',
        _timestamp: new Date().getTime(),
        phone: this.data.phone
      }
      const sign = makeSign(params, appid)
      params._sign = sign
      const res = await SendSMSCaptcha(params)
      this.$toast.success(res.msg)
      this.setData({
        'loginAndRegisterParam.uuid': res.data
      })
      return res
    }
  }
})
