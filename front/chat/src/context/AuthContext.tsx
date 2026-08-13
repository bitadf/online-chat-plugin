/* eslint-disable react-refresh/only-export-components */
import { createContext , useContext , useState , type ReactNode } from "react";
import { Navigate, Outlet, useNavigate } from "react-router";



interface AuthContextType{
    isAuthenticated : boolean ;
    loginSuccess : (token : string) => void;
    logout : () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({children} : {children : ReactNode}) => {

    const [isAuthenticated , setIsAuthenticated] = useState<boolean>(() => Boolean(localStorage.getItem('token')));

    const navigate = useNavigate();

    const loginSuccess = (token : string) => {
    localStorage.setItem('token' , token);
    setIsAuthenticated(true);
    navigate('/' , {replace : true});
    }

    const logout = () => {
        localStorage.removeItem('token');
        setIsAuthenticated(false);
        navigate('/login' , {replace : true});
    }

    return (
        <AuthContext.Provider value={{isAuthenticated , loginSuccess , logout}}>{children}</AuthContext.Provider>
    );
}

export const useAuth = () => {
    const context = useContext(AuthContext);
      if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}

export const ProtectedRoutes = () => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace />;
};
