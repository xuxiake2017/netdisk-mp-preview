import { behavior as computedBehavior } from 'miniprogram-computed';
import create from 'mini-stores'

import { GetAlbumList, GetImgList } from '../../api/img';
import { BatchDeleteFiles, DeleteFile, ReName } from '../../api/file';
import GlobalStore from '../../stores/GlobalStore'
import { device } from '../../conf/index'
import {
  ALBUM_UPDATED,
  FILE_DELETE_SUCCESS,
  FILE_UPLOAD_SUCCESS,
  MOVE_FILE_SUCCESS,
  PHOTO_BATCH_MOVE_SUCCESS,
  RECYCLE_RESTORE_SUCCESS,
} from '../../common/events'
import commonBehaviors from '../../common/behaviors/commonBehaviors';
import { verifyFileName } from '../../utils/validate';
import { FILE_TYPE } from '../../utils/fileUtils'

const stores = {
  '$data': GlobalStore,
}

const app = getApp()
const MAX_BATCH_OPERATION_COUNT = 100
const getMediaCoverUrl = item => item && item.fileOrigin &&
  (item.fileOrigin.fileType === FILE_TYPE.FILE_TYPE_OF_VIDEO
    ? item.fileMedia && item.fileMedia.thumbnailUrl
    : item.fileOrigin.previewUrl)

create.Component(stores, {
  behaviors: [
    computedBehavior,
    commonBehaviors,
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
    allPhotoCoverUrls: [],
    refresherTriggered: false,
    activeView: 'photos',
    albumList: [],
    albumListPagination: {
      total: 0,
      pageNum: 1,
      pageSize: 30,
    },
    albumListFinished: false,
    albumLoading: false,
    albumRefresherTriggered: false,
    selectionMode: false,
    selectedKeys: [],
    deleting: false,
    albumPickerShow: false,
  },
  lifetimes: {
    attached () {
      this.GetImgListWrap()
      this.setData({
        windowWidth: device.windowWidth
      })
      this.fileListChangedHandler = () => {
        this.resetImgList()
        this.albumListLoaded = false
        if (this.data.activeView === 'albums') {
          this.resetAlbumList()
        }
      }
      app.emitter.on(FILE_UPLOAD_SUCCESS, this.fileListChangedHandler)
      app.emitter.on(FILE_DELETE_SUCCESS, this.fileListChangedHandler)
      this.albumUpdatedHandler = (change = {}) => {
        this.albumListLoaded = false
        if (change.action === 'delete') return
        if (this.data.activeView === 'albums') this.resetAlbumList()
      }
      app.emitter.on(ALBUM_UPDATED, this.albumUpdatedHandler)
      this.albumMovedHandler = () => {
        this.albumListLoaded = false
        if (this.data.activeView === 'albums') this.resetAlbumList()
      }
      app.emitter.on(MOVE_FILE_SUCCESS, this.albumMovedHandler)
      this.photoBatchMovedHandler = () => {
        this.albumListLoaded = false
        if (this.data.activeView === 'albums') this.resetAlbumList()
      }
      app.emitter.on(PHOTO_BATCH_MOVE_SUCCESS, this.photoBatchMovedHandler)
      app.emitter.on(RECYCLE_RESTORE_SUCCESS, this.fileListChangedHandler)
    },
    detached () {
      app.emitter.off(FILE_UPLOAD_SUCCESS, this.fileListChangedHandler)
      app.emitter.off(FILE_DELETE_SUCCESS, this.fileListChangedHandler)
      app.emitter.off(ALBUM_UPDATED, this.albumUpdatedHandler)
      app.emitter.off(MOVE_FILE_SUCCESS, this.albumMovedHandler)
      app.emitter.off(PHOTO_BATCH_MOVE_SUCCESS, this.photoBatchMovedHandler)
      app.emitter.off(RECYCLE_RESTORE_SUCCESS, this.fileListChangedHandler)
    }
  },
  methods: {
    onViewChange (e) {
      const activeView = e.currentTarget.dataset.view
      if (activeView === this.data.activeView) return
      if (this.data.selectionMode) this.cancelSelection()
      this.setData({ activeView })
      if (activeView === 'albums' && !this.albumListLoaded) {
        this.resetAlbumList()
      }
    },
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
        allPhotoCoverUrls: [],
        finished: false,
        selectionMode: false,
        selectedKeys: [],
      })
      return this.GetImgListWrap(true)
    },
    async resetAlbumList () {
      this.setData({
        albumList: [],
        albumListFinished: false,
        albumListPagination: {
          total: 0,
          pageNum: 1,
          pageSize: this.data.albumListPagination.pageSize,
        },
      })
      return this.loadAlbumList(true)
    },
    async loadAlbumList (force = false) {
      if (this.albumRequestPending && !force) return undefined
      const requestId = (this.albumRequestId || 0) + 1
      this.albumRequestId = requestId
      this.albumRequestPending = true
      this.setData({ albumLoading: true })
      try {
        const result = await GetAlbumList({
          pageNum: this.data.albumListPagination.pageNum,
          pageSize: this.data.albumListPagination.pageSize,
        })
        if (requestId !== this.albumRequestId) return undefined
        const pageInfo = result.data
        this.albumListLoaded = true
        this.setData({
          albumList: force ? pageInfo.list : [...this.data.albumList, ...pageInfo.list],
          albumListPagination: {
            pageNum: pageInfo.pageNum,
            pageSize: pageInfo.pageSize,
            total: pageInfo.total,
          },
          albumListFinished: pageInfo.pageNum * pageInfo.pageSize >= pageInfo.total,
        })
        return result
      } catch (error) {
        if (requestId === this.albumRequestId) {
          this.$toast(error.msg || '相册加载失败')
          this.setData({ albumListFinished: true })
        }
        return undefined
      } finally {
        if (requestId === this.albumRequestId) {
          this.albumRequestPending = false
          this.setData({ albumLoading: false })
        }
      }
    },
    onAlbumClick (e) {
      const albumId = Number(e.currentTarget.dataset.id)
      const album = this.data.albumList.find(item => item.id === albumId)
      if (!album) return
      wx.navigateTo({
        url: `/pages/albumDetail/albumDetail?id=${album.id}&name=${encodeURIComponent(album.name)}`,
      })
    },
    showAllPhotos () {
      wx.navigateTo({
        url: '/pages/albumDetail/albumDetail?type=all&name=%E5%85%A8%E9%83%A8%E7%85%A7%E7%89%87',
      })
    },
    onAlbumScrollToLower () {
      if (this.data.albumLoading) return
      if (this.data.albumListFinished) return
      this.setData({ 'albumListPagination.pageNum': this.data.albumListPagination.pageNum + 1 })
      this.loadAlbumList()
    },
    async onAlbumRefresherRefresh () {
      this.setData({ albumRefresherTriggered: true })
      await this.resetAlbumList()
      this.setData({ albumRefresherTriggered: false })
    },
    onAlbumOption (e) {
      const albumId = Number(e.currentTarget.dataset.id)
      const album = this.data.albumList.find(item => item.id === albumId)
      if (!album) return
      wx.showActionSheet({
        itemList: ['重命名', '删除相册'],
        success: ({ tapIndex }) => {
          if (tapIndex === 0) {
            this.showAlbumEditor(album)
          } else if (tapIndex === 1) {
            this.deleteAlbum(album)
          }
        },
      })
    },
    showAlbumEditor (album) {
      wx.showModal({
        title: '重命名相册',
        content: album.name,
        editable: true,
        placeholderText: '请输入相册名称',
        confirmColor: '#6149f6',
        success: result => {
          if (result.confirm) this.renameAlbum(album, result.content)
        },
      })
    },
    renameAlbum (album, inputValue) {
      try {
        const albumName = (inputValue || '').trim()
        verifyFileName(albumName)
        ReName({
          parentId: album.parentId,
          key: album.key,
          fileName: albumName,
          isDir: 0,
        }).then(() => {
          this.$toast.success('相册重命名成功')
          app.emitter.emit(ALBUM_UPDATED, {
            action: 'rename',
            albumId: album.id,
            parentId: album.parentId,
          })
        }).catch(error => this.$toast(error.msg || '相册操作失败'))
      } catch (error) {
        this.$toast(error.message)
      }
    },
    deleteAlbum (album) {
      this.$showModal('删除相册', `确认删除“${album.name}”及其全部内容？`).then(() => {
        DeleteFile({ fileKey: album.key }).then(() => {
          this.$toast.success('相册已移入回收站')
          app.emitter.emit(ALBUM_UPDATED, {
            action: 'delete',
            albumId: album.id,
            parentId: album.parentId,
          })
          app.emitter.emit(FILE_DELETE_SUCCESS, {
            fileId: album.id,
            parentId: album.parentId,
            rootListAlreadyNotified: true,
          })
        }).catch(error => this.$toast(error.msg || '相册删除失败'))
      }).catch(() => {})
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
        const nextAllImgs = this.data.allImgs.concat(list_)
        const allPhotoCoverUrls = [...new Set(nextAllImgs
          .map(getMediaCoverUrl)
          .filter(Boolean))].slice(0, 4)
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
          allImgs: nextAllImgs,
          allPhotoCoverUrls,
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
      if (this.ignoredTap && this.ignoredTap.key === fileKey
        && Date.now() < this.ignoredTap.expiresAt) {
        this.ignoredTap = null
        return
      }
      if (this.data.selectionMode) {
        this.toggleImageSelection(fileKey)
        return
      }
      const currentImg = this.data.allImgs.find(item => item.key === fileKey)
      if (currentImg && currentImg.fileOrigin && currentImg.fileOrigin.fileType === FILE_TYPE.FILE_TYPE_OF_VIDEO) {
        const previewUrl = currentImg.fileOrigin.previewUrl
        if (!previewUrl) {
          this.$toast('视频正在处理中，请稍后再试')
          return
        }
        wx.previewMedia({
          sources: [{
            url: previewUrl,
            type: 'video',
            poster: currentImg.fileMedia && currentImg.fileMedia.thumbnailUrl,
          }],
          showmenu: true,
        })
        return
      }
      const current = currentImg && currentImg.fileOrigin && currentImg.fileOrigin.previewUrl
      if (!current) {
        wx.showToast({
          title: '图片暂无法预览',
          icon: 'none',
        })
        return
      }
      const urls = this.data.allImgs
        .filter(item => item.fileOrigin && item.fileOrigin.fileType !== FILE_TYPE.FILE_TYPE_OF_VIDEO)
        .map(item => item.fileOrigin && item.fileOrigin.previewUrl)
        .filter(Boolean)
      wx.previewImage({
        current, // 当前显示图片的http链接
        urls, // 需要预览的图片http链接列表
        showmenu: true
      })
    },
    onImgLongPress (e) {
      if (this.data.deleting) return
      const key = e.detail.key
      this.ignoredTap = { key, expiresAt: Date.now() + 600 }
      if (this.data.selectedKeys.includes(key)) return
      if (this.data.selectedKeys.length >= MAX_BATCH_OPERATION_COUNT) {
        this.$toast(`单次最多选择${MAX_BATCH_OPERATION_COUNT}个文件`)
        return
      }
      wx.vibrateShort()
      this.setData({
        selectionMode: true,
        selectedKeys: [...this.data.selectedKeys, key],
      })
    },
    toggleImageSelection (key) {
      const isSelected = this.data.selectedKeys.includes(key)
      if (!isSelected && this.data.selectedKeys.length >= MAX_BATCH_OPERATION_COUNT) {
        this.$toast(`单次最多选择${MAX_BATCH_OPERATION_COUNT}个文件`)
        return
      }
      const selectedKeys = isSelected
        ? this.data.selectedKeys.filter(item => item !== key)
        : [...this.data.selectedKeys, key]
      this.setData({
        selectionMode: selectedKeys.length > 0,
        selectedKeys,
      })
    },
    cancelSelection () {
      if (this.data.deleting || this.data.albumPickerShow) return
      this.setData({ selectionMode: false, selectedKeys: [] })
    },
    showAlbumPicker () {
      if (!this.data.selectedKeys.length || this.data.deleting) return
      this.setData({ albumPickerShow: true })
    },
    hideAlbumPicker () {
      this.setData({ albumPickerShow: false })
    },
    onAlbumPickerSuccess (event) {
      const result = event.detail || {}
      this.setData({
        albumPickerShow: false,
        selectionMode: false,
        selectedKeys: [],
      })
      app.emitter.emit(PHOTO_BATCH_MOVE_SUCCESS, result)
      this.$toast.success(result.movedCount > 0 ? `已添加${result.movedCount}个文件` : '文件已在该相册中')
    },
    deleteSelectedImages () {
      const selectedKeys = [...this.data.selectedKeys]
      if (!selectedKeys.length || this.data.deleting) return
      this.$showModal('删除文件', `确认将选中的${selectedKeys.length}个文件移入回收站？`).then(async () => {
        this.setData({ deleting: true })
        wx.showLoading({ title: '删除中', mask: true })
        try {
          await BatchDeleteFiles({ fileKeys: selectedKeys })
          this.setData({ selectionMode: false, selectedKeys: [] })
          app.emitter.emit(FILE_DELETE_SUCCESS, { parentId: null })
          this.$toast.success('文件已移入回收站')
        } catch (error) {
          this.$toast(error.msg || '文件删除失败')
        } finally {
          wx.hideLoading()
          this.setData({ deleting: false })
        }
      }).catch(() => {})
    }
  }
})
