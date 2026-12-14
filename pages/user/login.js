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
    smsPhone: '',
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
      const phone = String(this.data.phone || '').trim()
      const smsCaptcha = String(this.data.smsCaptcha || '').trim()
      if (!phone) {
        this.$toast('请输入手机号码！')
        return
      }
      if (!smsCaptcha) {
        this.$toast('请输入短信验证码！')
        return
      }
      if (!mobile(phone)) {
        this.$toast('请输入正确的手机号码！')
        return
      }
      if (!code(smsCaptcha, 4)) {
        this.$toast('短信验证码为4位数字！')
        return
      }
      if (!this.data.loginAndRegisterParam.uuid || this.data.smsPhone !== phone) {
        this.$toast('请先获取当前手机号的短信验证码！')
        return
      }
      this.setData({
        loginLoading: true,
      })
      this.loginAndRegister(phone, smsCaptcha)
    },
    loginAndRegister (phone, smsCaptcha) {
      wx.login({
        success: async (res) => {
          if (res.code) {
            const params = {
              code: res.code,
              uuid: this.data.loginAndRegisterParam.uuid,
              smsCaptcha,
              phone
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
    backToExperience () {
      if (getCurrentPages().length > 1) {
        wx.navigateBack()
      } else {
        wx.reLaunch({
          url: '/pages/IndexPage/IndexPage'
        })
      }
    },
    onPhoneInput (e) {
      const phone = e.detail
      if (phone === this.data.phone) {
        return
      }
      if (this.data.timer) {
        clearInterval(this.data.timer)
      }
      this.setData({
        phone,
        smsCaptcha: '',
        smsPhone: '',
        captcha: '',
        dialogShow: false,
        showCountDown: false,
        countDownTime: 60,
        timer: null,
        'loginAndRegisterParam.uuid': '',
      })
    },
    onSmsCaptchaInput (e) {
      this.setData({
        smsCaptcha: e.detail,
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
          dialogShow: true,
          captcha: '',
          verifyPass: false,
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
      const phone = String(this.data.phone || '').trim()
      const captcha = String(this.data.captcha || '').trim()
      if (!mobile(phone)) {
        this.$toast('请输入正确的手机号码！')
        return
      }
      if (!captcha) {
        this.$toast('请输入图形验证码！')
        return
      }
      if (!this.data.verifyCaptcha.uuid) {
        this.$toast('图形验证码已失效，请重新获取！')
        return
      }
      const params = {
        uuid: this.data.verifyCaptcha.uuid,
        captcha,
        phone,
      }
      this.setData({
        captchaVerifying: true,
      })
      try {
        const verifyRes = await VerifyCaptcha(params)
        if (this.data.phone !== phone) {
          this.$toast('手机号已变化，请重新获取验证码！')
          return
        }
        await this.sendSMSCaptcha(verifyRes.data, phone)
        this.startCountDown()
        this.setData({
          dialogShow: false,
          showCountDown: true,
          verifyPass: true,
          countDownTime: 60,
          captcha: '',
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
    async sendSMSCaptcha (captchaTicket, phone) {
      const params = {
        _appid: appid,
        _sign: '',
        _timestamp: new Date().getTime(),
        phone,
        captchaTicket,
      }
      const sign = makeSign(params, appid)
      params._sign = sign
      const res = await SendSMSCaptcha(params)
      this.$toast.success(res.msg)
      this.setData({
        'loginAndRegisterParam.uuid': res.data,
        smsPhone: phone,
      })
      return res
    }
  }
})
