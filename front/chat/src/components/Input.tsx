import React, { useState } from 'react'
import { FaEye, FaEyeSlash } from 'react-icons/fa';

interface InputProps{
    icon? : React.ReactNode ; 
    placeholder? : string ; 
    type? : string;
    value? : string ;
    onChange? : (e : React.ChangeEvent<HTMLInputElement>) => void;
    className? : string
}
export const Input :React.FC<InputProps>= ({icon ,
   placeholder , 
   type = "text" ,
   value , 
   onChange,
   className
  }) => {

    const [showPassword , setShowPassword] = useState(false);
    const isPassword = type === "password";
    
  return (
    <div className='flex items-center border border-border 
    rounded-xl px-3 py-3 bg-while/60 dark:bg-black/20'>
        <div className='text-primary ml-2 text-base sm:text-lg'>
            {icon}
        </div>
        <input
        type={isPassword ? (showPassword ? "text" : "password") : type}
        value={value}
        placeholder={placeholder}
        onChange={onChange}
        className={`w-full bg-transparent outline-none text-sm  ${className}`}/>

        {isPassword && (
          <button 
          type='button'
          onClick={() => setShowPassword(!showPassword)} 
          className='text-primary mr-2 cursor-pointer' >
            {showPassword ? <FaEyeSlash/> : <FaEye/>}
          </button>
        )}
    </div>
  )
}
