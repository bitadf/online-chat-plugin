import { useEffect, useState } from "react";
import { FaPhone, FaAngleDown } from "react-icons/fa";

import { FaUser, FaKey } from "react-icons/fa6";
import { Input } from "./Input";
import { useAuthStore } from "../store/authStore";
import {
  getRoles,
  login,
  register,
  type loginReq,
  type registerReq,
  type Role,
} from "../service/api";
import ThemeToggle from "./ThemeToggle";
import { invalidUserMessage, serverErrorInRegister, unexpectedErrorInRegister, validateLoginData, validateRegisterData ,successLoginMessage } from "../utils/authHelper";
import toast from "react-hot-toast";

import { roleLoadErrorMessage } from "../utils/messages";


const AuthPanel = () => {

  const [tab, setTab] = useState<"login" | "register">("login");

  const loginStore = useAuthStore((state) => state.login);

  const [loading, setLoading] = useState(false);
  

  const [roles, setRoles] = useState<Role[]>([]);
  const [repeatPass , setRepeatPass] = useState<string>("");
  const [registerData, setRegisterData] = useState<registerReq>({
    userName: "",
    password: "",
    phoneNumber: "",
    role: "user",
  });
  const [loginData, setLoginData] = useState<loginReq>({
    userName: "",
    password: "",
  });
  const fetchRoles = async () => {
      try {
        const res = await getRoles();
        if (res.success && res.data) {
          setRoles(res.data);

          if (res.data.length > 0) {
            setRegisterData((prev) => ({ ...prev, role: res.data![0].name }));
          }
        }
      } catch {
        toast.error(roleLoadErrorMessage);
      }
    };

  useEffect(() => {
    
    queueMicrotask(() => void fetchRoles());
  }, []);

  const handleLogin = async () => {
    setLoading(true);
    const validationRes = validateLoginData(loginData);
    if(!validationRes.success){
      setLoading(false);
      toast.error(invalidUserMessage);
      return;
    }
    try {
      const res = await login(loginData);
      if (res.data.success && res.data.accessToken && res.data.refreshToken) {
        loginStore(res.data.accessToken, res.data.refreshToken);

        toast.success(successLoginMessage);
      } else {

          toast.error(invalidUserMessage);
  
      }
    } catch {
      toast.error(serverErrorInRegister);

    } finally {
      setLoading(false);
    }
  };
  
  const handleRegister = async () => {
    setLoading(true);
    const validationRes = validateRegisterData(registerData ,repeatPass );
    if(validationRes.success === false){
      toast.error(validationRes.message);
      setLoading(false);
      return;
    }
    try{
      const res = await register(registerData);
      if(res.success){
        toast.success(validationRes.message);
        setTab("login");
      }else{
         toast.error(res.message || unexpectedErrorInRegister);
      }  
    }catch{
      toast.error(serverErrorInRegister);
    } finally {
      setLoading(false);
    }
  }
  return (
    <div dir="rtl" className="text-forground 
    p-6 overflow-y-auto scroll-smooth max-h-[85vh]">
      <ThemeToggle className="left-6"/>
      <div className="text-center mb-6">
        <div
          className="mx-auto w-16 h-16 flex items-center justify-center text-white 
         bg-gradient-to-r from-primary to-accent rounded-full
          text-xl sm:text-2xl"
        >
          <FaUser />
        </div>

        <h2
          className="mt-4 text-base md:text-xl
         font-bold text-primary"
        >
          {tab === "login" ? "خوش آمدید" : "ایجاد حساب"}
        </h2>

        <p
          className="text-primary 
        text-xs sm:text-sm
         mt-1"
        >
          {tab === "login" ? "برای ادامه وارد شوید" : "برای شروع ثبت‌نام کنید"}
        </p>
      </div>

      <div className="flex bg-muted rounded-xl p-1 mb-6">
        <button
          onClick={() => setTab("login")}
          className={`flex-1 py-2 rounded-lg 
              text-sm 
              transition-all duration-300 cursor-pointer ${
                tab === "login"
                  ? "bg-gradient-to-r from-primary to-accent text-white shadow"
                  : "text-primary hover:font-semibold"
              }`}
             
        >
          ورود
        </button>

        <button
          onClick={() => setTab("register")}
          className={`flex-1 py-2 rounded-lg 
              text-sm 
               duration-300 cursor-pointer ${
                 tab === "register"
                   ? "bg-gradient-to-r from-primary to-accent text-white shadow "
                   : "text-primary hover:font-semibold"
               }`}
        >
          ثبت نام
        </button>
      </div>

      <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (tab === "login") {
          handleLogin();
        } else {
          handleRegister();
        }
      }}
    >

        <Input
          icon={<FaUser />}
          placeholder="نام کاربری"
          value={tab === "login" ? loginData.userName : registerData.userName}
          onChange={(e) => {
            if (tab === "login") {
              setLoginData({ ...loginData, userName: e.target.value });
            } else {
              setRegisterData({ ...registerData, userName: e.target.value });
            }
          }}
        />

        <Input
          icon={<FaKey />}
          placeholder="رمز عبور"
          type="password"
          value={tab === "login" ? loginData.password : registerData.password}
          onChange={(e) => {
            if (tab === "login") {
              setLoginData({ ...loginData, password: e.target.value });
            } else {
              setRegisterData({ ...registerData, password: e.target.value });
            }
          }}
        />

        {tab === "register" && (
          <>
            <Input icon={<FaKey />}
             placeholder="تکرار رمز عبور " type="password" 
            value={repeatPass}
            onChange={(e) =>{setRepeatPass(e.target.value)}}/>

            <Input icon={<FaPhone />} placeholder="شماره تلفن"
            className="text-right "
             type="tel"
            value={registerData.phoneNumber}
            onChange={(e) =>
                  setRegisterData({ ...registerData, phoneNumber: e.target.value })
                }
             />
            <div className="relative dropdown-container">
              <select
                value={registerData.role}
                onChange={(e) =>
                  setRegisterData({ ...registerData, role: e.target.value })
                }
                className=" w-full border border-border 
            rounded-xl
            text-primary
      p-3
      bg-while/60 dark:bg-black
      text-sm
      appearance-none
      focus:outline-none
      focus:ring-2
      focus:ring-primary"
              >
                {roles.map((role) => (
                  <option
                    key={role.id}
                    value={role.id}
                    className="text-xs sm:text-sm"
                  >
                    {role.name}
                  </option>
                ))}
              </select>

              <span
                className="absolute left-3 top-1/2 -translate-y-1/2
               text-primary pointer-events-none"
              >
                <FaAngleDown />
              </span>
            </div>
          </>
        )}

        <button
          className="w-full mt-4 py-3 rounded-xl 
         bg-gradient-to-r from-primary to-accent
         text-white font-medium shadow
          hover:opacity-80 duration-300 transition-color
          disabled:opacity-50 cursor-pointer
         text-sm sm:text-lg"
          disabled={loading}
          onClick={tab === "login" ? handleLogin : handleRegister}
          type="submit"
        >
          {tab === "login" ? "ورود" : "ثبت‌نام"}
        </button>
      </form>

      {tab === "login" ? 
      
      <p
        className="text-center 
       text-xs sm:text-sm text-primary mt-4 cursor-pointer"
       onClick={() => setTab("register")}
      >
        حساب ندارید؟ ثبت‌نام کنید 
        
      </p>
      : 
      
      <p
        className="text-center 
       text-xs sm:text-sm text-primary mt-4 cursor-pointer"
       onClick={() => setTab("login")}
      >
      
          حساب دارید؟ وارد شوید
      </p>

      }
    </div>
  );
};

export default AuthPanel;
