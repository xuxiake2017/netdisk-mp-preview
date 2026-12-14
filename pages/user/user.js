import {
  GetDetail,
  Logout
} from '../../api/user';
import { USER_STATUS_MAP } from '../../common/constant';
import commonBehaviors from '../../common/behaviors/commonBehaviors';
import create from 'mini-stores'
import GlobalStore from '../../stores/GlobalStore'
import { FILE_DELETE_SUCCESS, FILE_UPLOAD_SUCCESS, RECYCLE_RESTORE_SUCCESS, USER_INFO_UPDATED } from '../../common/events';
import { setToken } from '../../conf/index';

const stores = {
  '$data': GlobalStore,
}

const app = getApp()

create.Component(stores, {

  behaviors: [
    commonBehaviors
  ],
  options: {
    // 组件样式隔离 apply-shared 表示页面 wxss 样式将影响到自定义组件
    styleIsolation: 'apply-shared'
  },

  /**
   * 页面的初始数据
   */
  data: {
    userInfo: {},
    USER_STATUS_MAP,
    loading: false,
    refresherTriggered: false,
  },
  lifetimes: {
    attached () {
      if (GlobalStore.data.isAuth === true) {
        this.GetDetailWrap()
      }
      this.userDataChangedHandler = () => {
        this.GetDetailWrap()
      }
      app.emitter.on(FILE_UPLOAD_SUCCESS, this.userDataChangedHandler)
      app.emitter.on(FILE_DELETE_SUCCESS, this.userDataChangedHandler)
      app.emitter.on(USER_INFO_UPDATED, this.userDataChangedHandler)
      app.emitter.on(RECYCLE_RESTORE_SUCCESS, this.userDataChangedHandler)
    },
    detached () {
      app.emitter.off(FILE_UPLOAD_SUCCESS, this.userDataChangedHandler)
      app.emitter.off(FILE_DELETE_SUCCESS, this.userDataChangedHandler)
      app.emitter.off(USER_INFO_UPDATED, this.userDataChangedHandler)
      app.emitter.off(RECYCLE_RESTORE_SUCCESS, this.userDataChangedHandler)
    }
  },
  methods: {
    async GetDetailWrap () {
      this.setData({
        loading: true
      })
      try {
        const result = await GetDetail()
        this.setData({
          userInfo: result.data,
          loading: false
        })
      } catch (error) {
        this.setData({
          loading: false
        })
      }
    },
    onLogout () {
      this.$showModal('提示', '确认切换账号？').then((result) => {
        Logout().then(async () => {
          await setToken('').catch(() => {})
          GlobalStore.data.isAuth = false
          GlobalStore.update()
          setTimeout(() => {
            wx.reLaunch({
              url: '/pages/user/login',
            })
          }, 500)
        }).catch((err) => {
          if (!err.handled) {
            this.$toast('账号切换失败！')
          }
        });
      })
    },
    goToUserInfo () {
      wx.navigateTo({
        url: '/pages/UserInfo/UserInfo'
      })
    },
    goToRecycle () {
      wx.navigateTo({
        url: '/pages/recycle/recycle'
      })
    },
    async onRefresherRefresh () {
      this.setData({
        refresherTriggered: true,
      })
      await this.GetDetailWrap()
      this.setData({
        refresherTriggered: false,
      })
    }
  }
})
