import { post } from '../utils/request'

export const GetImgList = params => {
  return post('img/toImgList', params)
}

export const GetAlbumList = params => {
  return post('img/listAlbums', params)
}

export const GetAlbumDetail = params => {
  return post('img/albumDetail', params)
}
