import dayjs from 'dayjs'
import commonBehaviors from '../../common/behaviors/commonBehaviors'
import photoSelection from '../../common/behaviors/photoSelection'
import { DeleteRecycle, GetRecycleList, RestoreRecycle } from '../../api/recycle'
import { RECYCLE_RESTORE_SUCCESS } from '../../common/events'
import { FILE_TYPE } from '../../utils/fileUtils'

const app = getApp()
const DAY_MS = 24 * 60 * 60 * 1000

Component({
  behaviors: [commonBehaviors, photoSelection],
  data: {
    customNavHeight: 0,
    items: [],
    groups: [],
    pageNum: 1,
    pageSize: 30,
    loading: false,
    finished: false,
    refresherTriggered: false,
    selectedMap: {},
    operating: false,
    FILE_TYPE,
  },
  lifetimes: {
    attached () {
      this.loadList(true)
    },
  },
  observers: {
    selectedKeys (selectedKeys = []) {
      const selectedMap = {}
      selectedKeys.forEach(id => { selectedMap[id] = true })
      this.setData({ selectedMap })
    },
  },
  methods: {
    getPhotoTileSelector () {
      return '.photo-selection-grid .recycle-item'
    },
    isPhotoSelectionBlocked () {
      return this.data.operating
    },
    onNavReady (e) {
      this.setData({ customNavHeight: e.detail.statusBarHeight + e.detail.navBarHeight })
    },
    async loadList (reset = false) {
      if (this.data.loading && !reset) return
      const requestId = (this.recycleListRequestId || 0) + 1
      this.recycleListRequestId = requestId
      const pageNum = reset ? 1 : this.data.pageNum + 1
      this.setData({ loading: true })
      let loaded = false
      try {
        const result = await GetRecycleList({ pageNum, pageSize: this.data.pageSize })
        if (requestId !== this.recycleListRequestId) return
        const pageInfo = result.data || {}
        const incoming = (pageInfo.list || []).map(item => this.normalizeItem(item))
        const items = reset ? incoming : this.data.items.concat(incoming)
        this.setData({
          items,
          groups: this.groupItems(items),
          pageNum,
          finished: pageNum >= (pageInfo.pages || 0),
        })
        loaded = true
      } catch (error) {
        if (requestId === this.recycleListRequestId) this.$toast(error.msg || '回收站加载失败')
      } finally {
        if (requestId === this.recycleListRequestId) {
          this.setData({ loading: false, refresherTriggered: false }, () => {
            if (loaded && requestId === this.recycleListRequestId) this.refreshPhotoDragLayout()
          })
        }
      }
    },
    normalizeItem (item) {
      const overTime = new Date(item.overTime).getTime()
      const remainingDays = Math.max(0, Math.ceil((overTime - Date.now()) / DAY_MS))
      let coverUrl = ''
      if (item.fileType === FILE_TYPE.FILE_TYPE_OF_PIC) coverUrl = item.previewUrl || ''
      if (item.fileType === FILE_TYPE.FILE_TYPE_OF_VIDEO) coverUrl = item.thumbnailUrl || ''
      return { ...item, remainingDays, coverUrl }
    },
    groupItems (items) {
      const today = dayjs().format('YYYY-MM-DD')
      const yesterday = dayjs().subtract(1, 'day').format('YYYY-MM-DD')
      const map = {}
      items.forEach(item => {
        const dateKey = dayjs(item.deleteTime).format('YYYY-MM-DD')
        if (!map[dateKey]) {
          map[dateKey] = {
            dateKey,
            title: dateKey === today ? '今天' : (dateKey === yesterday ? '昨天' : dayjs(item.deleteTime).format('YYYY/MM/DD')),
            items: [],
          }
        }
        map[dateKey].items.push(item)
      })
      return Object.keys(map).sort((a, b) => b.localeCompare(a)).map(key => map[key])
    },
    async onRefresh () {
      if (this.data.operating) return
      this.setData({ refresherTriggered: true })
      this.cancelSelection()
      await this.loadList(true)
    },
    onScrollToLower () {
      if (this.data.loading || this.data.finished || this.data.operating) return
      this.loadList()
    },
    onItemTap (e) {
      const item = e.currentTarget.dataset.item
      if (this.data.operating || this.shouldIgnorePhotoTap(item.recycleId)) return
      if (this.data.selectionMode) {
        this.toggleImageSelection(item.recycleId)
        return
      }
      if (item.fileType === FILE_TYPE.FILE_TYPE_OF_PIC && item.coverUrl) {
        const urls = this.data.items
          .filter(file => file.fileType === FILE_TYPE.FILE_TYPE_OF_PIC && file.coverUrl)
          .map(file => file.coverUrl)
        wx.previewImage({ current: item.coverUrl, urls })
        return
      }
      if (item.fileType === FILE_TYPE.FILE_TYPE_OF_VIDEO) {
        if (!item.previewUrl) {
          this.$toast('视频正在处理中，暂时无法预览')
          return
        }
        wx.previewMedia({
          sources: [{
            url: item.previewUrl,
            type: 'video',
            poster: item.thumbnailUrl,
          }],
          showmenu: true,
        })
      }
    },
    restoreSelected () {
      if (!this.data.selectedKeys.length || this.data.operating) return
      this.cancelPhotoDrag()
      this.$showModal('恢复文件', `确认恢复选中的${this.data.selectedKeys.length}项？`).then(() => {
        this.runBatch('restore')
      }).catch(() => {})
    },
    deleteSelected () {
      if (!this.data.selectedKeys.length || this.data.operating) return
      this.cancelPhotoDrag()
      this.$showModal('彻底删除', `彻底删除后无法恢复，确认删除选中的${this.data.selectedKeys.length}项？`).then(() => {
        this.runBatch('delete')
      }).catch(() => {})
    },
    async runBatch (action) {
      if (this.data.operating) return
      const selectedIds = new Set(this.data.selectedKeys)
      const selected = this.data.items.filter(item => selectedIds.has(item.recycleId))
      if (!selected.length) return
      this.setData({ operating: true })
      wx.showLoading({ title: action === 'restore' ? '恢复中' : '删除中', mask: true })
      let successCount = 0
      let firstError = ''
      for (const item of selected) {
        try {
          if (action === 'restore') {
            await RestoreRecycle({ recycleId: item.recycleId, fileKey: item.key })
          } else {
            await DeleteRecycle(item.recycleId)
          }
          successCount += 1
        } catch (error) {
          if (!firstError) firstError = error.msg || '操作失败'
        }
      }
      wx.hideLoading()
      this.setData({ operating: false })
      this.cancelSelection()
      await this.loadList(true)
      if (successCount > 0 && action === 'restore') {
        app.emitter.emit(RECYCLE_RESTORE_SUCCESS)
      }
      if (successCount === selected.length) {
        this.$toast.success(action === 'restore' ? '恢复成功' : '已彻底删除')
      } else if (successCount > 0) {
        this.$toast(`成功${successCount}项，失败${selected.length - successCount}项`)
      } else {
        this.$toast(firstError || '操作失败')
      }
    },
  },
})
