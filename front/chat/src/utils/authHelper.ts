import type { loginReq, registerReq } from "../service/api";

export interface Validation{
    success : boolean;
    message : string;
}

export const verifyPassAndRepeat = (pass : string , repeat : string) : boolean => {
    return pass === repeat;
}
const phoneRegex = /^\+?[0-9]{11,12}$/;
const usernameRegex = /^[\p{L}0-9_]{3,30}$/u;
const isValidPhone = (phone : string) : boolean => {
  return phoneRegex.test(phone);
  
}
const isValidUserName = (username : string) : boolean => {
  return usernameRegex.test(username);

}
const invalidUserNameMessage = "نام کاربری باید حداقل سه کاراکتر و شامل حروف، عدد یا _ باشد";
const invalidPhoneMessage = "تلفن همراه نامعتبر است.";
const invalidRepeatPass = "رمزعبور و تکرار آن یکسان نیستند.";
const missingParamMessage = "لطفا همه ی فیلد ها را پر کنید";
const successRegisterMessage = "کاربر با موفقیت ثبت شد.";
export const unexpectedErrorInRegister = "خطا در ثبت نام.لطفا دوباره تلاش کنید."
export const serverErrorInRegister = "خطای سرور."

export const validateRegisterData =(registerData : registerReq , repeatPass : string) : Validation => {

    if(!registerData.password || !registerData.phoneNumber || !registerData.role || !registerData.userName || !repeatPass){
        return {
        success : false,
        message : missingParamMessage,
        };
    }
    if(!verifyPassAndRepeat(registerData.password , repeatPass)){
        return {
            success : false,
            message : invalidRepeatPass
        };   
    }
    if(!isValidPhone(registerData.phoneNumber)){
        return {
        success : false,
        message : invalidPhoneMessage,
        }
       
       
    }
    if(!isValidUserName(registerData.userName)){
        return {
        success : false,
        message : invalidUserNameMessage,
        }
    }
    return {
    success: true,
    message: successRegisterMessage,
  };
}
export const invalidUserMessage = "نام کاربری یا پسورد اشتباه است.";
export const successLoginMessage = "ورود موفقیت آمیز بود.";

export const unexpextedErrorLogin = "خطا در ورود."
export const validateLoginData = (loginData : loginReq) : Validation => {
        if(!loginData.password || !loginData.userName){
        return {
        success : false,
        message : missingParamMessage,
        };
    }
        if(!isValidUserName(loginData.userName)){
        return {
        success : false,
        message : invalidUserNameMessage,
        }
    }
    return {
    success: true,
    message: successLoginMessage,
  };


}
