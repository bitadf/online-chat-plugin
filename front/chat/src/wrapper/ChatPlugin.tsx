import { useEffect } from "react";
import AuthPanel from "../components/AuthPanel";
import { useAuthStore } from "../store/authStore";
import { Toaster } from "react-hot-toast";
import ChatPanel from "../components/ChatPanel";
import { HiChatBubbleLeftRight} from "react-icons/hi2";
import UsersPanel from "../components/UsersPanel";
import { useChatStore } from "../store/ChatStore";
import { connectSocket } from "../service/socket";

const ChatPlugin = () => {
    //const [open , setOpen] = useState(false);
    const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
    const accessToken = useAuthStore((state) => state.accessToken);
    const open = useChatStore((state) => state.open);
    const setOpen = useChatStore((state) => state.setOpen);
    const selectedChat = useChatStore((state) => state.selectedChat);

    // On first mount (e.g. after a page refresh) the store may already be
    // authenticated from localStorage, but the socket was never connected —
    // previously connectSocket() was only ever called from inside login().
    // If the stored access token has already expired, the socket's own
    // connect_error handling will surface that; the next authenticated HTTP
    // request will still go through the normal 401 -> refresh -> retry flow.
    useEffect(() => {
      if (isAuthenticated && accessToken) {
        connectSocket(accessToken);
      }
    }, [isAuthenticated, accessToken]);

  return (
    <>
     <Toaster
        position="top-left"
        
        toastOptions={{
          duration: 3000,

          style: {
            direction : 'rtl' , 
            background: "var(--color-bg-to)",
            color: "var(--color-foreground)",
            border: "1px solid var(--color-border)",
            borderRadius: "px",
            padding: "12px 16px",
          },

          success: {
            iconTheme: {
              primary: "oklch(0.72 0.11 178)",
              secondary: "white",
            },

            style: {
              border: "1px solid var(--color-mint-500)",
            },
          },

          error: {
            iconTheme: {
              primary: "var(--color-destructive)",
              secondary: "white",
            },

            style: {
            // background: "var(--color-destructive)",
            // color: "var(--color-foreground)",
            //   border: "1px solid var(--color-destructive)",
            },
          },
        }}
      />
    <button 
    onClick={() => setOpen(!open)}
    className="fixed cursor-pointer
    bottom-6 right-6 z-50
     bg-primary text-white p-3 rounded-full shadow-lg hover:scale-105 transition"
        >
        <HiChatBubbleLeftRight size={22}/>
    </button>

    {open && (
        <div className="scroller fixed bottom-20 right-6 z-50
         w-[360px] max-w-[80vw]
         
         custom-scrollbar
       
        bg-white/80 dark:bg-black/40 backdrop-blur-xl
             border border-border !rounded-3xl
        
             shadow-2xl

        ">
          {!isAuthenticated ? (
            <AuthPanel />
          ) : selectedChat ? (
            <ChatPanel chatId={selectedChat.chatId}
            receiverId={selectedChat.receiverId}
            receiverName={selectedChat.receiverName}/>
            
          ) : (
            <UsersPanel />
          )}
        </div>
    )}
    </>
  )
}

export default ChatPlugin
