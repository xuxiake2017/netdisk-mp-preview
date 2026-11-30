import { behavior as computedBehavior } from 'miniprogram-computed';
import { styleObj2StyleStr } from '../../utils/util';
import {
  GetDetail,
  uploadAvatarAction,
  updateUserInfo,
} from '../../api/user';
import Toast from '../../common/behaviors/Toast';
import commonBehaviors from '../../common/behaviors/commonBehaviors';
import { uploadFile } from '../../utils/request';
import { USER_INFO_UPDATED } from '../../common/events';

const app = getApp()

const updateHandler = async (params) => {
  try {
    const res = await updateUserInfo(params)
    Toast.success('修改成功！')
    return true
  } catch (error) {
    Toast(error.msg || '用户信息修改失败！')
    return false
  }
}

Component({
  behaviors: [
    computedBehavior,
    commonBehaviors,
  ],
  data: {
    customNavHeight: 0,
    modifyDialogShow: false,
    fieldValue: '',
    userInfo: {},
  },
  computed: {
    contentStyle: data => {
      const styleObj = {
        height: `calc(100vh - ${data.customNavHeight}px)`
      }
      return styleObj2StyleStr(styleObj)
    }
  },
  methods: {
    onNavReady (e) {
      const {
        statusBarHeight,
        navBarHeight,
      } = e.detail
      this.setData({
        customNavHeight: statusBarHeight + navBarHeight
      })
    },
    onDialogConfirm () {
      if (!this.data.fieldValue) {
        Toast('请输入昵称！')
        return
      }
      this.setData({
        'userInfo.nickName': this.data.fieldValue,
        modifyDialogShow: false,
      })
    },
    onDialogCancel () {
      this.setData({
        modifyDialogShow: false,
      })
    },
    onDialogClose () {
      this.setData({
        modifyDialogShow: false,
      })
    },
    clearInput (e) {
      const field = e.target.dataset.field
      this.setData({
        [field]: '',
      })
    },
    async init () {
      try {
        const res = await GetDetail()
        this.setData({
          userInfo: res.data
        })
      } catch (error) {
        
      }
    },
    onAvatarClick () {
      wx.navigateTo({
        url: '/pages/UserInfo/AvatarCropper/AvatarCropper'
      })
    },
    async uploadAvatar (tempFilePath) {
      try {
        const res = await uploadFile(uploadAvatarAction, {
          filePath: tempFilePath,
          name: 'file',
        })
        this.setData({
          'userInfo.avatar': res.data,
        })
        app.emitter.emit(USER_INFO_UPDATED)
      } catch (error) {
        if (!error.handled) {
          this.$toast.error(error.msg || error.errMsg || '头像上传失败！')
        }
      }
    },
    updateNickName () {
      this.setData({
        fieldValue: this.data.userInfo.nickName,
        modifyDialogShow: true,
      })
    },
    async onSubmit () {
      const {
        avatar,
        nickName,
        id,
      } = this.data.userInfo
      const params = {
        avatar,
        nickName,
        id,
      }
      const updated = await updateHandler(params)
      if (updated) {
        app.emitter.emit(USER_INFO_UPDATED)
      }
    }
  },
  lifetimes: {
    ready () {
      this.init()
      this.avatarCropperOverHandler = tempFilePath => {
        this.uploadAvatar(tempFilePath)
      }
      app.emitter.on('avatarCropperOver', this.avatarCropperOverHandler)
    },
    detached () {
      if (this.avatarCropperOverHandler) {
        app.emitter.off('avatarCropperOver', this.avatarCropperOverHandler)
      }
    }
  }
})
