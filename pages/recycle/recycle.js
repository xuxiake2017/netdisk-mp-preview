import dayjs from 'dayjs'
import commonBehaviors from '../../common/behaviors/commonBehaviors'
import { DeleteRecycle, GetRecycleList, RestoreRecycle } from '../../api/recycle'
import { RECYCLE_RESTORE_SUCCESS } from '../../common/events'
import { FILE_TYPE } from '../../utils/fileUtils'

const app = getApp()
const MAX_SELECTION_COUNT = 100
const DAY_MS = 24 * 60 * 60 * 1000

Component({
  behaviors: [commonBehaviors],
  data: {
    customNavHeight: 0,
    items: [],
    groups: [],
    pageNum: 1,
    pageSize: 30,
    loading: false,
    finished: false,
    refresherTriggered: false,
    selectionMode: false,
    selectedIds: [],
    selectedMap: {},
    operating: false,
    FILE_TYPE,
  },
  lifetimes: {
    attached () {
      this.loadList(true)
    },
  },
  methods: {
    onNavReady (e) {
      this.setData({ customNavHeight: e.detail.statusBarHeight + e.detail.navBarHeight })
    },
    async loadList (reset = false) {
      if (this.data.loading) return
      const pageNum = reset ? 1 : this.data.pageNum
      this.setData({ loading: true })
      try {
        const result = await GetRecycleList({ pageNum, pageSize: this.data.pageSize })
        const pageInfo = result.data || {}
        const incoming = (pageInfo.list || []).map(item => this.normalizeItem(item))
        const items = reset ? incoming : this.data.items.concat(incoming)
        this.setData({
          items,
          groups: this.groupItems(items),
          pageNum,
          finished: pageNum >= (pageInfo.pages || 0),
        })
      } catch (error) {
        this.$toast(error.msg || '回收站加载失败')
      } finally {
        this.setData({ loading: false, refresherTriggered: false })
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
      this.setData({ refresherTriggered: true })
      this.cancelSelection()
      await this.loadList(true)
    },
    onLoadMore () {
      if (this.data.loading || this.data.finished) return
      this.setData({ pageNum: this.data.pageNum + 1 }, () => this.loadList())
    },
    onItemLongPress (e) {
      const item = e.currentTarget.dataset.item
      this.setData({ selectionMode: true }, () => this.toggleItem(item.recycleId))
    },
    onItemTap (e) {
      const item = e.currentTarget.dataset.item
      if (this.data.selectionMode) {
        this.toggleItem(item.recycleId)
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
    toggleItem (recycleId) {
      const selectedIds = this.data.selectedIds.slice()
      const index = selectedIds.indexOf(recycleId)
      if (index >= 0) {
        selectedIds.splice(index, 1)
      } else {
        if (selectedIds.length >= MAX_SELECTION_COUNT) {
          this.$toast(`一次最多选择${MAX_SELECTION_COUNT}项`)
          return
        }
        selectedIds.push(recycleId)
      }
      const selectedMap = {}
      selectedIds.forEach(id => { selectedMap[id] = true })
      this.setData({ selectedIds, selectedMap, selectionMode: selectedIds.length > 0 })
    },
    cancelSelection () {
      this.setData({ selectionMode: false, selectedIds: [], selectedMap: {} })
    },
    restoreSelected () {
      if (!this.data.selectedIds.length || this.data.operating) return
      this.$showModal('恢复文件', `确认恢复选中的${this.data.selectedIds.length}项？`).then(() => {
        this.runBatch('restore')
      }).catch(() => {})
    },
    deleteSelected () {
      if (!this.data.selectedIds.length || this.data.operating) return
      this.$showModal('彻底删除', `彻底删除后无法恢复，确认删除选中的${this.data.selectedIds.length}项？`).then(() => {
        this.runBatch('delete')
      }).catch(() => {})
    },
    async runBatch (action) {
      const selected = this.data.items.filter(item => this.data.selectedMap[item.recycleId])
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
