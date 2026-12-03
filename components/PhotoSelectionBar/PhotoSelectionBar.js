Component({
  properties: {
    deleting: {
      type: Boolean,
      value: false,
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
