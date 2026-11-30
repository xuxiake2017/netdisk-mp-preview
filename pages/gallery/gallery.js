import { behavior as computedBehavior } from 'miniprogram-computed';
import create from 'mini-stores'

import { GetImgList } from '../../api/img';
import GlobalStore from '../../stores/GlobalStore'
import { device } from '../../conf/index'
import { FILE_DELETE_SUCCESS, FILE_UPLOAD_SUCCESS } from '../../common/events'

const stores = {
  '$data': GlobalStore,
}

const app = getApp()

create.Component(stores, {
  behaviors: [
    computedBehavior,
  ],
  options: {
    // 组件样式隔离 apply-shared 表示页面 wxss 样式将影响到自定义组件
    styleIsolation: 'apply-shared'
  },
  /**
   * 页面的初始数据
   */
  data: {
    // 图片列表
    imgList: [],
    // 分页参数
    pagination: {
      total: 0,
      pageNum: 1,
      pageSize: 20
    },
    // 加载中
    loading: true,
    // 加载结束
    finished: false,
    windowWidth: 375,
    allImgs: [],
    refresherTriggered: false,
  },
  lifetimes: {
    attached () {
      this.GetImgListWrap()
      this.setData({
        windowWidth: device.windowWidth
      })
      this.fileListChangedHandler = () => {
        this.resetImgList()
      }
      app.emitter.on(FILE_UPLOAD_SUCCESS, this.fileListChangedHandler)
      app.emitter.on(FILE_DELETE_SUCCESS, this.fileListChangedHandler)
    },
    detached () {
      app.emitter.off(FILE_UPLOAD_SUCCESS, this.fileListChangedHandler)
      app.emitter.off(FILE_DELETE_SUCCESS, this.fileListChangedHandler)
    }
  },
  methods: {
    // 触底
    onScrollToLower () {
      if(this.data.finished || this.data.loading) {
        return
      }
      this.setData({
        'pagination.pageNum': this.data.pagination.pageNum + 1
      })
      this.GetImgListWrap()
    },
    // 监听用户下拉刷新事件
    async onRefresherRefresh () {
      this.setData({
        refresherTriggered: true,
      })
      await this.resetImgList()
      this.setData({
        refresherTriggered: false,
      })
    },
    async resetImgList () {
      this.setData({
        pagination: {
          total: 0,
          pageNum: 1,
          pageSize: this.data.pagination.pageSize,
        },
        imgList: [],
        allImgs: [],
        finished: false,
      })
      return this.GetImgListWrap(true)
    },
    async GetImgListWrap (force = false) {
      if (this.imgListRequestPending && !force) {
        return undefined
      }
      const requestId = (this.imgListRequestId || 0) + 1
      this.imgListRequestId = requestId
      this.imgListRequestPending = true
      const params = {
        ...this.data.pagination
      }
      this.setData({
        loading: true
      })
      try {
        const result = await GetImgList(params)
        if (requestId !== this.imgListRequestId) {
          return undefined
        }
        const {
          pageInfo: {
            pageNum,
            pageSize,
            total,
            list: list_
          }
        } = result.data
        let finished = false
        // 判断是否结束加载
        if(pageNum * pageSize >= total) {
          finished = true
        }
        this.setData({
          imgList: [...this.data.imgList, ...result.data.list],
          pagination: {
            pageNum,
            pageSize,
            total,
          },
          finished,
          allImgs: this.data.allImgs.concat(list_)
        })
        return result
      } catch (error) {
        if (requestId !== this.imgListRequestId) {
          return undefined
        }
        this.setData({
          finished: true
        })
        return undefined
      } finally {
        if (requestId === this.imgListRequestId) {
          this.imgListRequestPending = false
          this.setData({
            loading: false,
          })
        }
      }
    },
    onImgClick (e) {
      const fileKey = e.detail.key
      const currentImg = this.data.allImgs.find(item => item.key === fileKey)
      const current = currentImg && currentImg.fileOrigin && currentImg.fileOrigin.previewUrl
      if (!current) {
        wx.showToast({
          title: '图片暂无法预览',
          icon: 'none',
        })
        return
      }
      const urls = this.data.allImgs
        .map(item => item.fileOrigin && item.fileOrigin.previewUrl)
        .filter(Boolean)
      wx.previewImage({
        current, // 当前显示图片的http链接
        urls, // 需要预览的图片http链接列表
        showmenu: true
      })
    }
  }
})
