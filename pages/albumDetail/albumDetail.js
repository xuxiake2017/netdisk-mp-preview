import { GetAlbumDetail, GetImgList } from '../../api/img'
import { BatchDeleteFiles, DeleteFile, ReName } from '../../api/file'
import { device } from '../../conf/index'
import commonBehaviors from '../../common/behaviors/commonBehaviors'
import { behavior as computedBehavior } from 'miniprogram-computed'
import { styleObj2StyleStr } from '../../utils/util'
import { verifyFileName } from '../../utils/validate'
import { ALBUM_UPDATED, FILE_DELETE_SUCCESS, PHOTO_BATCH_MOVE_SUCCESS } from '../../common/events'
import { FILE_TYPE } from '../../utils/fileUtils'

const app = getApp()
const MAX_BATCH_OPERATION_COUNT = 100

const mergeImageGroups = (currentGroups, nextGroups) => {
  const groups = [...currentGroups]
  nextGroups.forEach(group => {
    const dateKey = Object.keys(group)[0]
    const lastGroup = groups[groups.length - 1]
    const lastDateKey = lastGroup && Object.keys(lastGroup)[0]
    if (lastDateKey === dateKey) {
      lastGroup[dateKey] = [...lastGroup[dateKey], ...group[dateKey]]
    } else {
      groups.push(group)
    }
  })
  return groups
}

Component({
  behaviors: [computedBehavior, commonBehaviors],
  data: {
    customNavHeight: 0,
    isAllPhotos: false,
    albumId: null,
    album: null,
    albumName: '相册详情',
    imgList: [],
    allImgs: [],
    pagination: {
      total: 0,
      pageNum: 1,
      pageSize: 30,
    },
    loading: false,
    finished: false,
    refresherTriggered: false,
    windowWidth: 375,
    selectionMode: false,
    selectedKeys: [],
    deleting: false,
    albumPickerShow: false,
  },
  computed: {
    contentStyle: data => styleObj2StyleStr({
      height: `calc(100vh - ${data.customNavHeight}px)`,
    }),
  },
  methods: {
    onLoad (options) {
      const isAllPhotos = options.type === 'all'
      const albumId = isAllPhotos ? -1 : Number(options.id)
      if (!isAllPhotos && !Number.isInteger(albumId)) {
        this.$toast('相册参数错误')
        wx.navigateBack()
        return
      }
      let albumName = '相册详情'
      if (options.name) {
        try {
          albumName = decodeURIComponent(options.name)
        } catch (error) {
          albumName = options.name
        }
      }
      this.setData({
        isAllPhotos,
        albumId,
        albumName,
        windowWidth: device.windowWidth,
      })
      this.loadAlbumDetail(true)
    },
    onNavReady (e) {
      const { statusBarHeight, navBarHeight } = e.detail
      this.setData({ customNavHeight: statusBarHeight + navBarHeight })
    },
    onMore () {
      if (this.data.isAllPhotos || !this.data.album) return
      wx.showActionSheet({
        itemList: ['重命名', '删除相册'],
        success: ({ tapIndex }) => {
          if (tapIndex === 0) {
            this.showRenameModal()
          } else if (tapIndex === 1) {
            this.deleteAlbum()
          }
        },
      })
    },
    showRenameModal () {
      wx.showModal({
        title: '重命名相册',
        content: this.data.album.name,
        editable: true,
        placeholderText: '请输入相册名称',
        confirmColor: '#6149f6',
        success: result => {
          if (result.confirm) this.renameAlbum(result.content)
        },
      })
    },
    renameAlbum (inputValue) {
      try {
        const albumName = (inputValue || '').trim()
        verifyFileName(albumName)
        ReName({
          parentId: this.data.album.parentId,
          key: this.data.album.key,
          fileName: albumName,
          isDir: 0,
        }).then(() => {
          this.setData({
            albumName,
            'album.name': albumName,
          })
          this.$toast.success('相册重命名成功')
          app.emitter.emit(ALBUM_UPDATED, {
            action: 'rename',
            albumId: this.data.album.id,
            parentId: this.data.album.parentId,
          })
        }).catch(error => this.$toast(error.msg || '相册重命名失败'))
      } catch (error) {
        this.$toast(error.message)
      }
    },
    deleteAlbum () {
      this.$showModal('删除相册', `确认将“${this.data.album.name}”及其中内容移入回收站？`).then(() => {
        DeleteFile({ fileKey: this.data.album.key }).then(() => {
          this.$toast.success('相册已移入回收站')
          app.emitter.emit(ALBUM_UPDATED, {
            action: 'delete',
            albumId: this.data.album.id,
            parentId: this.data.album.parentId,
          })
          app.emitter.emit(FILE_DELETE_SUCCESS, {
            fileId: this.data.album.id,
            parentId: this.data.album.parentId,
            rootListAlreadyNotified: true,
          })
          wx.navigateBack()
        }).catch(error => this.$toast(error.msg || '相册删除失败'))
      }).catch(() => {})
    },
    async onRefresherRefresh () {
      if (this.data.deleting) return
      this.setData({ refresherTriggered: true })
      await this.resetAlbumDetail()
      this.setData({ refresherTriggered: false })
    },
    onScrollToLower () {
      if (this.data.finished || this.data.loading) return
      this.setData({ 'pagination.pageNum': this.data.pagination.pageNum + 1 })
      this.loadAlbumDetail()
    },
    resetAlbumDetail () {
      this.setData({
        imgList: [],
        allImgs: [],
        finished: false,
        selectionMode: false,
        selectedKeys: [],
        pagination: {
          total: 0,
          pageNum: 1,
          pageSize: this.data.pagination.pageSize,
        },
      })
      return this.loadAlbumDetail(true)
    },
    async loadAlbumDetail (force = false) {
      if (this.requestPending && !force) return undefined
      const requestId = (this.requestId || 0) + 1
      this.requestId = requestId
      this.requestPending = true
      this.setData({ loading: true })
      try {
        const pagination = {
          pageNum: this.data.pagination.pageNum,
          pageSize: this.data.pagination.pageSize,
        }
        const result = this.data.isAllPhotos
          ? await GetImgList(pagination)
          : await GetAlbumDetail({ parentId: this.data.albumId, ...pagination })
        if (requestId !== this.requestId) return undefined
        const images = this.data.isAllPhotos ? result.data.pageInfo : result.data.images
        const imageGroups = result.data.list
        const nextData = {
          imgList: force ? imageGroups : mergeImageGroups(this.data.imgList, imageGroups),
          allImgs: force ? images.list : [...this.data.allImgs, ...images.list],
          pagination: {
            total: images.total,
            pageNum: images.pageNum,
            pageSize: images.pageSize,
          },
          finished: images.pageNum * images.pageSize >= images.total,
        }
        if (!this.data.isAllPhotos && result.data.album) {
          nextData.album = result.data.album
          nextData.albumName = result.data.album.name
        }
        this.setData(nextData)
        return result
      } catch (error) {
        if (requestId === this.requestId) {
          this.$toast(error.msg || '相册加载失败')
          this.setData({ finished: true })
        }
        return undefined
      } finally {
        if (requestId === this.requestId) {
          this.requestPending = false
          this.setData({ loading: false })
        }
      }
    },
    onImgClick (e) {
      if (this.ignoredTap && this.ignoredTap.key === e.detail.key
        && Date.now() < this.ignoredTap.expiresAt) {
        this.ignoredTap = null
        return
      }
      if (this.data.selectionMode) {
        this.toggleImageSelection(e.detail.key)
        return
      }
      const currentImg = this.data.allImgs.find(item => item.key === e.detail.key)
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
        this.$toast('图片暂无法预览')
        return
      }
      const urls = this.data.allImgs
        .filter(item => item.fileOrigin && item.fileOrigin.fileType !== FILE_TYPE.FILE_TYPE_OF_VIDEO)
        .map(item => item.fileOrigin && item.fileOrigin.previewUrl)
        .filter(Boolean)
      wx.previewImage({ current, urls, showmenu: true })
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
    async onAlbumPickerSuccess (event) {
      const result = event.detail || {}
      this.setData({
        albumPickerShow: false,
        selectionMode: false,
        selectedKeys: [],
      })
      app.emitter.emit(PHOTO_BATCH_MOVE_SUCCESS, result)
      await this.resetAlbumDetail()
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
          app.emitter.emit(FILE_DELETE_SUCCESS, {
            parentId: this.data.isAllPhotos ? null : this.data.albumId,
          })
          await this.resetAlbumDetail()
          this.$toast.success('文件已移入回收站')
        } catch (error) {
          this.$toast(error.msg || '文件删除失败')
        } finally {
          wx.hideLoading()
          this.setData({ deleting: false })
        }
      }).catch(() => {})
    },
  },
})
