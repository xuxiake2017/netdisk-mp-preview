const accountInfo = wx.getAccountInfoSync();

const env = accountInfo.miniProgram.envVersion || "develop";

export default env;

