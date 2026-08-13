import { useEffect, useMemo, useState } from "react";
import { FaAngleDown, FaTrash } from "react-icons/fa";
import ThemeToggle from "./ThemeToggle";
import {
  createChat,
  deleteChat,
  getChats,
  getRoles,
  getUsers,
  logoutApi,
  type Chat,
  type Role,
} from "../service/api";
import toast from "react-hot-toast";
import { CgLogOut } from "react-icons/cg";
import {
  chatLoadErrorMessage,
  emptyChatMessage,
  emptyUserMessage,
  roleLoadErrorMessage,
  userLoadErrorMessage,
} from "../utils/messages";
import { useAuthStore } from "../store/authStore";
import UserCard from "./UserCard";
import { useChatStore } from "../store/ChatStore";

const UsersPanel = () => {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const openChat = useChatStore((state) => state.openChat);

  const [tab, setTab] = useState<"chats" | "users">("chats");
  const [roles, setRoles] = useState<Role[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | "">("");
  const [usersByRole, setUsersByRole] = useState<Record<string, string[]>>({});
  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);
  const [openingUser, setOpeningUser] = useState<string | null>(null);
  const [deletingChat, setDeletingChat] = useState<string | null>(null);
  const [chatError, setChatError] = useState(false);
  const [userError, setUserError] = useState(false);

  const selectedRole = roles.find((role) => role.id === selectedRoleId);
  const visibleUsers = useMemo(() => {
    if (selectedRoleId === "") return [];
    return (usersByRole[String(selectedRoleId)] ?? []).filter(
      (userName) => userName !== user?.username,
    );
  }, [selectedRoleId, usersByRole, user?.username]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      const [rolesResult, usersResult, chatsResult] = await Promise.allSettled([
        getRoles(),
        getUsers(),
        getChats(),
      ]);
      if (!active) return;

      if (rolesResult.status === "fulfilled" && rolesResult.value.success) {
        const nextRoles = rolesResult.value.data ?? [];
        setRoles(nextRoles);
        setSelectedRoleId(nextRoles[0]?.id ?? "");
      } else {
        setRoles([]);
        toast.error(roleLoadErrorMessage);
      }

      if (usersResult.status === "fulfilled" && usersResult.value.success) {
        setUsersByRole(usersResult.value.data ?? {});
        setUserError(false);
      } else {
        setUsersByRole({});
        setUserError(true);
        toast.error(userLoadErrorMessage);
      }

      if (chatsResult.status === "fulfilled" && chatsResult.value.success) {
        setChats(chatsResult.value.data ?? []);
        setChatError(false);
      } else {
        setChats([]);
        setChatError(true);
        toast.error(chatLoadErrorMessage);
      }
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    await logoutApi(refreshToken);
    logout();
  };

  const handleOpenUser = async (userName: string) => {
    setOpeningUser(userName);
    try {
      const result = await createChat({ receiverUsername: userName });
      if (!result.success || !result.data?.chatId) {
        toast.error(result.message || "خطا در ایجاد گفتگو");
        return;
      }
      const role = selectedRole?.id.toString();
      openChat({
        chatId: result.data.chatId,
        receiverId: 0,
        receiverName: userName,
        role,
      });
    } catch {
      toast.error("خطا در ایجاد گفتگو");
    } finally {
      setOpeningUser(null);
    }
  };

  const handleDeleteChat = async (chat: Chat) => {
    if (!window.confirm("آیا از حذف این گفتگو مطمئن هستید؟")) return;
    setDeletingChat(chat.chatId);
    try {
      const result = await deleteChat(chat.chatId);
      if (!result.success) {
        toast.error(result.message || "حذف گفتگو با خطا مواجه شد");
        return;
      }
      setChats((current) =>
        current.filter((item) => item.chatId !== chat.chatId),
      );
      toast.success("گفتگو حذف شد");
    } catch {
      toast.error("حذف گفتگو با خطا مواجه شد");
    } finally {
      setDeletingChat(null);
    }
  };

  return (
    <div className="p-6 overflow-y-auto scroll-smooth max-h-[85vh] flex flex-col min-h-[50vh]">
      <ThemeToggle />
      <button
        aria-label="خروج"
        className="fixed p-3 cursor-pointer hover:opacity-60 duration-300 transition-color self-end disabled:opacity-50 text-xl sm:text-2xl text-primary"
        onClick={handleLogout}
      >
        <CgLogOut />
      </button>
      <div className="p-2 mb-2 items-center">
        <h2 className="text-lg font-bold text-primary text-center">گفتگو ها</h2>
      </div>
      <div className="flex rounded-xl p-1 mb-2 gap-2 border-b border-border bg-muted">
        <button
          onClick={() => setTab("chats")}
          className={`flex-1 py-2 rounded-lg text-sm duration-300 cursor-pointer ${tab === "chats" ? "bg-gradient-to-r from-primary to-accent text-white shadow" : "text-primary hover:font-semibold"}`}
        >
          چت ها
        </button>
        <button
          onClick={() => setTab("users")}
          className={`flex-1 py-2 rounded-lg text-sm duration-300 cursor-pointer ${tab === "users" ? "bg-gradient-to-r from-primary to-accent text-white shadow" : "text-primary hover:font-semibold"}`}
        >
          کاربران
        </button>
      </div>

      {loading ? (
        <p className="p-6 text-center text-primary">در حال بارگذاری...</p>
      ) : tab === "users" ? (
        <>
          <div className="p-4 border-b border-border">
            <div className="relative dropdown-container">
              <select
                value={selectedRoleId}
                onChange={(event) =>
                  setSelectedRoleId(Number(event.target.value))
                }
                className="w-full border border-border rounded-xl text-primary p-3 bg-while/60 dark:bg-black text-sm appearance-none focus:outline-none focus:ring-2 focus:ring-primary"
                disabled={roles.length === 0}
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
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-primary pointer-events-none">
                <FaAngleDown />
              </span>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 scrollbar-thin">
            {userError ? (
              <h2 className="text-base font-bold text-primary text-center">
                {userLoadErrorMessage}
              </h2>
            ) : visibleUsers.length === 0 ? (
              <h2 className="text-base font-bold text-primary text-center">
                {emptyUserMessage}
              </h2>
            ) : (
              visibleUsers.map((userName, index) => (
                <button
                  type="button"
                  key={userName}
                  className="block w-full text-right disabled:opacity-50"
                  disabled={openingUser !== null}
                  onClick={() => void handleOpenUser(userName)}
                >
                  <UserCard
                    index={index}
                    userName={userName}
                    role={selectedRole?.name ?? ""}
                  />
                </button>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 overflow-y-auto p-3 space-y-2 scrollbar-thin">
          {chatError ? (
            <h2 className="text-base font-bold text-primary text-center">
              {chatLoadErrorMessage}
            </h2>
          ) : chats.length === 0 ? (
            <h2 className="text-base font-bold text-primary text-center">
              {emptyChatMessage}
            </h2>
          ) : (
            chats.map((chat, index) => (
              <div key={chat.chatId} className="relative">
                <UserCard
                  index={index}
                  userName={chat.userName}
                  role={
                    roles.find((role) => String(role.id) === String(chat.role))
                      ?.name ?? chat.role
                  }
                  onClick={() =>
                    openChat({
                      chatId: chat.chatId,
                      receiverId: chat.userId,
                      receiverName: chat.userName,
                      role: chat.role,
                    })
                  }
                  onDelete={() => void handleDeleteChat(chat)}
                  deleting={deletingChat === chat.chatId}
                />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default UsersPanel;
