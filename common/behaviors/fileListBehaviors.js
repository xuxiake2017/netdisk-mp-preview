import {
  GetFileList,
  ReName,
  GetFileMediaInfo,
  MkDir,
  CheckMd5,
  UploadMD5,
  fileUploadAction,
  DeleteFile,
} from '../../api/file'
import { behavior as computedBehavior } from 'miniprogram-computed';
import dayjs from 'dayjs';
import commonBehaviors from './commonBehaviors';
import { verifyFileName } from '../../utils/validate';
import { ALBUM_UPDATED, FILE_DELETE_SUCCESS, FILE_RENAME_SUCCESS, FILE_UPLOAD_SUCCESS } from '../events';
import { uploadFile } from '../../utils/request';

const app = getApp()
const fileSystemManager = wx.getFileSystemManager()
const UPLOAD_CONCURRENCY = 3

const getFileExtension = filePath => {
  const match = filePath.match(/\.[^./\\]+$/)
  return match ? match[0] : ''
}

const fileOptionsDir = [
  {
    name: '重命名',
    icon: 'icon-rename',
    value: 'rename'
  },
  {
    name: '删除',
    icon: 'icon-delete',
    value: 'delete'
  },
  {
    name: '移动',
    icon: 'icon-move',
    value: 'move'
  },
]
export default Behavior({
  behaviors: [
    computedBehavior,
    commonBehaviors,
  ],
  data: {
    // 文件列表
    fileList: [],
    // 分页参数
    pagination: {
      total: 0,
      pageNum: 1,
      pageSize: 20
    },
    // 查询过滤条件
    filters: {
      parentId: -1,
      fileRealName: ''
    },
    // 是否展示文件操作弹窗
    show: false,
    // 加载中
    loading: true,
    // 加载结束
    finished: false,
    optFile: {
      fileName: ''
    },
    optDialogShow: false,
    // dialog行为（重命名reName；新建文件夹makeDir）
    dialogAction: 'reName',
    fileName: '',
    uploadPopupShow: false,
    fileOptions: [],
  },
  computed: { // 注意： computed 函数中不能访问 this ，只有 data 对象可供访问
    // 对话框标题
    optDialogTitle: data => {
      switch (data.dialogAction) {
        case 'reName':
          return '重命名'
        case 'makeDir':
          return '新建文件夹'
      }
    },
    showEmpty: data => {
      return !data.loading && data.fileList.length === 0
    },
  },
  methods: {
    // 获取文件列表
    async getFileList(force = false) {
      if (this.fileListRequestPending && !force) {
        return undefined
      }
      const requestId = (this.fileListRequestId || 0) + 1
      this.fileListRequestId = requestId
      this.fileListRequestPending = true
      this.setData({
        loading: true,
        finished: false,
      })
      const params = {
        ...this.data.pagination,
        ...this.data.filters,
        orderBy: app.globalData.orderBy
      }
      try {
        const res = await GetFileList(params)
        if (requestId !== this.fileListRequestId) {
          return undefined
        }
        const data = res.data
        const {
          list,
          pageNum,
          pageSize,
          total
        } = data.pageInfo
        let finished = false
        // 判断是否结束加载
        if(pageNum * pageSize >= total) {
          finished = true
        }
        this.setData({
          fileList: [ ...this.data.fileList, ...list ],
          pagination: {
            pageNum,
            pageSize,
            total
          },
          finished
        })
        if (this.data.hasOwnProperty('pathname')) {
          this.setData({
            pathname: data.pathname
          })
        }
        return res
      } catch (error) {
        if (requestId !== this.fileListRequestId) {
          return undefined
        }
        console.error(error)
        this.setData({
          finished: true
        })
        return undefined
      } finally {
        if (requestId === this.fileListRequestId) {
          this.fileListRequestPending = false
          this.setData({
            loading: false,
          })
        }
      }
    },
    resetFileList () {
      this.setData({
        'pagination.pageNum': 1,
        fileList: [],
      })
      return this.getFileList(true)
    },
    // 对文件进行操作
    fileOptHandler(event) {
      const optFile = event.detail.file
      this.setData({
        show: true,
        optFile,
        fileOptions: fileOptionsDir
      })
    },
    // 文件操作对话框关闭
    onPopupClose() {
      this.setData({
        show: false
      })
    },
    // 文件操作项点击
    async onOptClick (e) {
      this.setData({
        show: false,
      })
      const opt = e.detail.opt
      switch (opt.value) {
        case 'rename':
          this.setData({
            dialogAction: 'reName',
            optDialogShow: true,
            fileName: this.data.optFile.fileName
          })
          break
        case 'delete':
          this.DeleteFileWrap()
          break
        case 'move':
          app.globalData.moveOptFile = this.data.optFile
          this.refreshAfterMove = true
          wx.navigateTo({
            url: '/pages/fileMove/fileMove'
          })
          break
      }
    },
    // 文件点击事件处理
    onFileClick (event) {
      const file = event.detail.file
      const {
        id,
        fileType,
        fileName,
        key: fileKey,
      } = file
      switch(fileType) {
        case app.globalData.FILE_TYPE.FILE_TYPE_OF_DIR:  // 文件夹
          wx.navigateTo({
            url: `/pages/fileList/fileList?fileId=${id}`
          })
          break
        case app.globalData.FILE_TYPE.FILE_TYPE_OF_PIC: // 图片
          console.log('pic')
          wx.previewImage({
            urls: [
              file.thumbnailUrl
            ],
            showmenu: true,
          })
          break
        case app.globalData.FILE_TYPE.FILE_TYPE_OF_VIDEO: // 视频
          console.log('video')
          GetFileMediaInfo({ fileKey }).then(res => {
            if (!res.data.fileMedia) {
              this.$toast('暂不支持该文件预览！')
              return
            }
            const previewUrl =  res.data.fileOrigin.previewUrl
            const poster =  res.data.fileMedia.thumbnailUrl
            wx.previewMedia({
              sources: [
                {
                  url: previewUrl,
                  type: 'video',
                  poster: poster
                }
              ],
              showmenu: true,
            })
          })
          break
        case app.globalData.FILE_TYPE.FILE_TYPE_OF_MUSIC: // 音频
          console.log('music')
          wx.navigateTo({
            url: `/pages/MediaPreview/MediaPreview?fileKey=${fileKey}`
          })
          break
      }
    },
    // 对话框点击确认
    onDialogConfirm () {
      switch (this.data.dialogAction) {
        case 'reName':
          this.reNameHandler()
          break
        case 'makeDir':
          this.makeDirHandler()
          break
      }
    },
    // 对话框点击取消
    onDialogCancel () {
      this.setData({
        optDialogShow: false,
        fileName: ''
      })
    },
    // 对话框关闭（点击遮罩层触发）
    onDialogClose () {
    },
    // 重命名操作
    reNameHandler () {
      try {
        verifyFileName(this.data.fileName)
        const parentId = this.data.optFile.parentId == null
          ? this.data.filters.parentId
          : this.data.optFile.parentId
        const params = {
          parentId,
          key: this.data.optFile.key,
          fileName: this.data.fileName,
          isDir: this.data.optFile.isDir
        }
        ReName(params).then(res => {
          this.$toast.success('重命名成功！')
          this.setData({
            optDialogShow: false
          })
          const isDirectory = Number(this.data.optFile.isDir) === 0
            || Number(this.data.optFile.fileType) === app.globalData.FILE_TYPE.FILE_TYPE_OF_DIR
          if (isDirectory) {
            app.emitter.emit(ALBUM_UPDATED, {
              action: 'rename',
              albumId: this.data.optFile.id,
              parentId: params.parentId,
              source: this,
            })
          } else if (Number(params.parentId) === -1) {
            app.emitter.emit(FILE_RENAME_SUCCESS, {
              fileId: this.data.optFile.id,
              parentId: params.parentId,
              source: this,
            })
          }
          this.resetFileList()
        }).catch(res => {
          this.$toast(res.msg || '重命名失败！')
        })
      } catch (error) {
        console.log(error.message);
        this.$toast(error.message)
      }
    },
    // 新建文件夹操作
    makeDirHandler () {
      try {
        verifyFileName(this.data.fileName)
        const params = {
          parentId: this.data.filters.parentId,
          fileName: this.data.fileName,
        }
        MkDir(params).then(res => {
          this.$toast.success('新建文件夹成功！')
          this.setData({
            optDialogShow: false
          })
          app.emitter.emit(ALBUM_UPDATED, {
            action: 'create',
            albumId: res.data && res.data.id,
            parentId: params.parentId,
            source: this,
          })
          this.resetFileList()
        }).catch(res => {
          this.$toast(res.msg || '新建文件夹失败！')
        })
      } catch (error) {
        console.log(error.message);
        this.$toast(error.message)
      }
    },
    onUploadFile () {
      this.setData({
        uploadPopupShow: true
      })
    },
    onUploadPopupClose () {
      this.setData({
        uploadPopupShow: false
      })
    },
    /**
     * 检查文件MD5
     * @param {String} tempFilePath 文件临时路径
     * @param {String} fileRealName 文件名
     */
    async checkMd5Wrap (tempFilePath, fileRealName = '') {
      const {
        digest: md5Hex,
        size: fileSize,
      } = await new Promise((resolve, reject) => {
        fileSystemManager.getFileInfo({
          filePath: tempFilePath,
          digestAlgorithm: 'md5',
          success: resolve,
          fail: reject,
        })
      })
      if (!fileRealName) {
        // 扩展名，包含.
        const extName = getFileExtension(tempFilePath)
        fileRealName = `${dayjs().format('YYYY-MM-DD_HHmmss')}_${md5Hex.substring(0, 4)}${extName}`
      }
      const checkMd5Result = await CheckMd5({ md5Hex })
      if (checkMd5Result.data === 20033) { // 不存在该MD5值
        const formData = {
          md5Hex,
          parentId: this.data.filters.parentId,
          lastModifiedDate: new Date().getTime(),
          fileRealName
        }
        await uploadFile(fileUploadAction, {
          filePath: tempFilePath,
          name: 'file',
          formData,
        })
      } else if (checkMd5Result.data === 20034) { // 存在该MD5值
        const params = {
          md5Hex,
          fileSize,
          parentId: this.data.filters.parentId,
          fileRealName
        }
        await UploadMD5(params)
      } else {
        const error = new Error(`无法识别的 MD5 检查状态：${checkMd5Result.data}`)
        error.code = 'UNKNOWN_MD5_STATUS'
        throw error
      }
      return true
    },
    async uploadFiles (files) {
      if (!files.length) {
        this.$toast('请选择文件！')
        return
      }

      await this.$showLoading('上传中')
      const results = new Array(files.length)
      let nextIndex = 0

      const worker = async () => {
        while (nextIndex < files.length) {
          const currentIndex = nextIndex
          nextIndex += 1
          const file = files[currentIndex]
          try {
            await this.checkMd5Wrap(file.path, file.name)
            results[currentIndex] = {
              success: true,
              file,
            }
          } catch (error) {
            console.error('upload file failed:', file.name || file.path, error)
            results[currentIndex] = {
              success: false,
              file,
              error,
            }
          }
        }
      }

      const workerCount = Math.min(UPLOAD_CONCURRENCY, files.length)
      await Promise.all(Array.from({ length: workerCount }, () => worker()))
      this.$hideLoading()

      const successCount = results.filter(item => item.success).length
      const failedResults = results.filter(item => !item.success)

      if (successCount > 0) {
        app.emitter.emit(FILE_UPLOAD_SUCCESS, {
          parentId: this.data.filters.parentId,
        })
        this.resetFileList()
      }

      if (failedResults.length === 0) {
        this.$toast.success(`成功上传 ${successCount} 个文件`)
      } else if (failedResults.some(item => item.error && item.error.handled)) {
        return
      } else if (successCount > 0) {
        this.$toast(`成功 ${successCount} 个，失败 ${failedResults.length} 个`)
      } else {
        const error = failedResults[0].error || {}
        this.$toast(error.msg || error.errMsg || error.message || '文件上传失败！')
      }
    },
    uploadImg () {
      wx.chooseImage({
        success: res => {
          const files = res.tempFilePaths.map(path => ({ path }))
          this.uploadFiles(files)
        }
      })
    },
    onUploadItemClick (e) {
      this.setData({
        uploadPopupShow: false
      })
      const type = e.detail.type
      switch (type) {
        case 'pic':
          this.uploadImg()
          break
        case 'video':
          wx.chooseVideo({
            sourceType: ['album','camera'],
            maxDuration: 60,
            camera: 'back',
            success: res => {
              this.uploadFiles([{ path: res.tempFilePath }])
            }
          })
          break
        case 'dir':
          this.setData({
            dialogAction: 'makeDir',
            optDialogShow: true,
          })
          break
        case 'wechat':
          wx.chooseMessageFile({
            count: 10,
            type: 'all',
            success: res => {
              const files = (res.tempFiles || []).map(({ name, path }) => ({
                name,
                path,
              }))
              this.uploadFiles(files)
            }
          })
          break
      }
    },
    // 文件删除
    DeleteFileWrap () {
      this.$showModal('提示', '确认删除该文件？').then(() => {
        const params = {
          fileKey: this.data.optFile.key
        }
        DeleteFile(params).then((result) => {
          this.$toast.success('删除成功！')
          app.emitter.emit(FILE_DELETE_SUCCESS, {
            fileId: this.data.optFile.id,
            parentId: this.data.optFile.parentId == null
              ? this.data.filters.parentId
              : this.data.optFile.parentId,
            source: this,
          })
          this.resetFileList().then(res => {
            if (res && Object.prototype.hasOwnProperty.call(this.data, 'searchResult')) {
              this.setData({ searchResult: res.data.pageInfo.total })
            }
          })
        }).catch((err) => {
          this.$toast('删除失败！')
        });
      }).catch((err) => {
      });
    },
    onUploadImg () {
      this.uploadImg()
    },
    clearInput () {
      this.setData({
        fileName: ''
      })
    },
  }
})
