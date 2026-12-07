Component({
  properties: {
    anchorToContainer: Boolean,
    deleting: {
      type: Boolean,
      value: false,
    },
    primaryText: {
      type: String,
      value: '添加到',
    },
    dangerText: {
      type: String,
      value: '删除',
    },
    primaryIcon: {
      type: String,
      value: '',
    },
  },
  methods: {
    onCancel () {
      this.triggerEvent('cancel')
    },
    onAdd () {
      if (!this.data.deleting) this.triggerEvent('add')
    },
    onDelete () {
      if (!this.data.deleting) this.triggerEvent('delete')
    },
  },
})
