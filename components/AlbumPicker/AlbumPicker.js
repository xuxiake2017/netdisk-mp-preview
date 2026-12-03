import { GetAlbumList } from '../../api/img'
import { BatchMoveImages } from '../../api/file'
import commonBehaviors from '../../common/behaviors/commonBehaviors'
import { verifyFileName } from '../../utils/validate'

Component({
  behaviors: [commonBehaviors],
  properties: {
    show: {
      type: Boolean,
      value: false,
    },
    fileKeys: {
      type: Array,
      value: [],
    },
  },
  data: {
    albums: [],
    pageNum: 1,
    pageSize: 30,
    finished: false,
    loading: false,
    submitting: false,
  },
  observers: {
    show (show) {
      if (show) this.resetAlbums()
    },
  },
  methods: {
    onClose () {
      if (!this.data.submitting) this.triggerEvent('close')
    },
    async resetAlbums () {
      this.setData({
        albums: [],
        pageNum: 1,
        finished: false,
      })
      await this.loadAlbums(true)
    },
    async loadAlbums (reset = false) {
      if (this.data.loading || (!reset && this.data.finished)) return
      this.setData({ loading: true })
      try {
        const result = await GetAlbumList({
          pageNum: this.data.pageNum,
          pageSize: this.data.pageSize,
        })
        const pageInfo = result.data
        const albums = pageInfo.list.map(album => ({
          ...album,
          coverUrl: album.coverUrls && album.coverUrls.length > 0
            ? album.coverUrls[0]
            : '',
        }))
        this.setData({
          albums: reset ? albums : [...this.data.albums, ...albums],
          pageNum: pageInfo.pageNum,
          finished: pageInfo.pageNum * pageInfo.pageSize >= pageInfo.total,
        })
      } catch (error) {
        this.$toast(error.msg || '相册加载失败')
      } finally {
        this.setData({ loading: false })
      }
    },
    onScrollToLower () {
      if (this.data.loading || this.data.finished) return
      this.setData({ pageNum: this.data.pageNum + 1 })
      this.loadAlbums()
    },
    onAlbumTap (event) {
      this.moveImages({
        targetParentId: Number(event.currentTarget.dataset.id),
      })
    },
    onCreateAlbum () {
      if (this.data.submitting) return
      wx.showModal({
        title: '新建相册',
        editable: true,
        placeholderText: '请输入相册名称',
        confirmColor: '#6149f6',
        success: result => {
          if (!result.confirm) return
          try {
            const albumName = (result.content || '').trim()
            verifyFileName(albumName)
            this.moveImages({ newAlbumName: albumName })
          } catch (error) {
            this.$toast(error.message)
          }
        },
      })
    },
    async moveImages (target) {
      if (this.data.submitting || !this.data.fileKeys.length) return
      this.setData({ submitting: true })
      wx.showLoading({ title: '添加中', mask: true })
      let response
      let requestError
      try {
        response = await BatchMoveImages({
          fileKeys: this.data.fileKeys,
          ...target,
        })
      } catch (error) {
        requestError = error
      }
      await new Promise(resolve => {
        wx.hideLoading({ complete: resolve })
      })
      this.setData({ submitting: false })
      if (requestError) {
        this.$toast(requestError.msg || '添加到相册失败')
        return
      }
      this.triggerEvent('success', response.data)
    },
  },
})
