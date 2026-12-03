import { del, get, post } from '../utils/request'

export const GetRecycleList = params => get('recycle/toRecycleList', params)

export const RestoreRecycle = params => post('recycle/reback', params)

export const DeleteRecycle = recycleId => del(`recycle/delete/${recycleId}`)
