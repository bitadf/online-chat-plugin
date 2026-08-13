import React from 'react'
import { FaArrowLeft } from 'react-icons/fa';
import ThemeToggle from './ThemeToggle';
import { CgLogOut } from "react-icons/cg";

interface ChatHeaderProps{
    userName : string;
    onBack : () => void;
}
const ChatHeader : React.FC<ChatHeaderProps> = ({userName , onBack}) => {
  return (
     <div
            className="
            flex
            items-center
            justify-between
            px-6
            py-4
            w-full
            border-b
            border-border
            bg-transparent
            
          "
          >
            
            <div className="flex items-center gap-3">

              <div
                    className="
                    w-10 h-10 sm:w-12 sm:h-12
                     rounded-full
                  bg-gradient-to-br from-foreground
                  to-primary text-white text-xl
                  flex items-center justify-center"
                  >
                    {userName.charAt(0)}
                  </div>
    
              <div>
                <h2
                  className="
                  text-primary
                  text-lg sm:text-xl
                  font-semibold
                "
                >
                 {userName}
                </h2>
    
              
              </div>
            </div>
{/*     
           <ThemeToggle className = "left-10"/> */}

             <button
        aria-label="خروج"
        className=" py-3 cursor-pointer hover:opacity-60 duration-300 transition-color disabled:opacity-50 text-xl sm:text-2xl text-primary"
        onClick={onBack}
      >
        <FaArrowLeft />
      </button>
      
          </div>
    
  )
}

export default ChatHeader
