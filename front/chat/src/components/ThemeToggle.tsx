import { useState } from "react";
import { PiMoonFill, PiSunFill } from "react-icons/pi";

interface ThemeToggleProps{
  className? : string
}
const ThemeToggle : React.FC<ThemeToggleProps> = ({className}) => {
    const [darkMode , setDarkMode] = useState(() => document.documentElement.classList.contains("dark"));

    const toggleDark = () => {
        document.documentElement.classList.toggle("dark");
        setDarkMode(document.documentElement.classList.contains("dark"));
    }
      return (
    <button
      onClick={toggleDark}
      className={`fixed p-3 cursor-pointer
       rounded-full shadow-lg text-white
        bg-gradient-to-r from-primary to-accent
       hover:opacity-80 duration-300 transition-color
          disabled:opacity-50 cursor-pointer text-xl sm:text-2xl
           ${className}`}
    >
      {darkMode ? <PiSunFill/> : <PiMoonFill  />}
    </button>
  );

}
export default ThemeToggle;
