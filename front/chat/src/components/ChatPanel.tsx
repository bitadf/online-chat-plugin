import { useEffect, useRef, useState } from "react";
import {
  FaPaperclip,
  FaPaperPlane,
  FaTrash,
  FaEdit,
  FaFileAlt,
  FaFileArchive,
  FaFileImage,
  FaFilePdf,
  FaFileWord,
  FaRedo,
} from "react-icons/fa";
import ChatHeader from "./ChatHeader";
import { useAuthStore } from "../store/authStore";
import { useChatStore } from "../store/ChatStore";
import { getSocket, joinChat, leaveChat } from "../service/socket";
import {
  deleteMessageApi,
  downloadFile,
  getMessages,
  sendMessage as sendMessageApi,
  updateMessage,
  type Message,
} from "../service/api";
import toast from "react-hot-toast";

interface LocalMessage extends Message {
  localId?: string;
  status?: "pending" | "success" | "failed";
  retryBatchId?: string;
  retryText?: string;
  retryFiles?: File[];
}

interface ChatPanelProps {
  receiverId: number;
  chatId: string;
  receiverName?: string;
}

const MAX_FILE_SIZE = 100 * 1024 * 1024;
const MAX_FILES = 5;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
  "text/plain",
]);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|pdf|txt)$/i;

const ChatPanel: React.FC<ChatPanelProps> = ({ chatId, receiverName }) => {
  const userId = useAuthStore((state) => state.user?.id) ?? 0;
  const closeChat = useChatStore((state) => state.closeChat);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<LocalMessage[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [previewUrls, setPreviewUrls] = useState<Record<number, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    bottomRef.current?.scrollIntoView({ behavior });
  };

  const loadMessages = async (initial = false) => {
    if (initial) setLoadingMessages(true);
    try {
      const result = await getMessages(chatId);
      if (result.success) {
        setMessages(result.data);
        window.setTimeout(() => scrollToBottom("instant"), 0);
      }
    } catch {
      toast.error("خطا در بارگذاری پیام‌ها");
    } finally {
      if (initial) setLoadingMessages(false);
    }
  };

  useEffect(() => {
    queueMicrotask(() => void loadMessages(true));
    // The chatId is the lifecycle boundary for this panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    const join = () => joinChat(chatId);
    join();
    socket.on("connect", join);

    const handleNewMessage = (data: { chatId?: string; senderId?: number }) => {
      if (data.chatId !== chatId || data.senderId === userId) return;
      void loadMessages();
    };
    socket.on("new-message", handleNewMessage);

    return () => {
      socket.off("connect", join);
      socket.off("new-message", handleNewMessage);
      leaveChat(chatId);
    };
    // The socket instance is intentionally captured for this panel lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId, userId]);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length]);

  useEffect(() => {
    let cancelled = false;
    const createdUrls: string[] = [];
    const loadPreviews = async () => {
      const entries = await Promise.all(
        messages
          .filter((item) => item.fileUrl && item.mimeType?.startsWith("image/"))
          .map(async (item) => {
            try {
              const blob = await downloadFile(item.fileUrl!);
              const url = URL.createObjectURL(blob);
              createdUrls.push(url);
              return [item.id, url] as const;
            } catch {
              return null;
            }
          }),
      );
      if (!cancelled) {
        setPreviewUrls(Object.fromEntries(entries.filter(Boolean) as [string | number, string][]));
      }
    };
    void loadPreviews();
    return () => {
      cancelled = true;
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [messages]);

  const getFileIcon = (mimeType: string | null) => {
    if (!mimeType) return <FaFileAlt />;
    if (mimeType.startsWith("image/")) return <FaFileImage />;
    if (mimeType.includes("pdf")) return <FaFilePdf />;
    if (mimeType.includes("word") || mimeType.includes("document")) return <FaFileWord />;
    if (mimeType.includes("zip") || mimeType.includes("rar")) return <FaFileArchive />;
    return <FaFileAlt />;
  };

  const validateFiles = (files: File[]) => {
    if (files.length > MAX_FILES) {
      toast.error("حداکثر ۵ فایل قابل ارسال است");
      return false;
    }
    const invalid = files.find(
      (file) =>
        file.size > MAX_FILE_SIZE ||
        (!ALLOWED_MIME_TYPES.has(file.type) && !ALLOWED_EXTENSIONS.test(file.name)),
    );
    if (invalid) {
      toast.error("فقط فایل‌های jpg، png، pdf و txt تا حجم ۱۰۰ مگابایت مجاز هستند");
      return false;
    }
    return true;
  };

  const sendPayload = async (text: string, files: File[], batchId: string) => {
    const optimistic: LocalMessage[] = [];
    if (text) {
      optimistic.push({
        id: -Date.now(),
        localId: `${batchId}:text`,
        senderId: userId,
        text,
        time: new Date().toISOString(),
        fileName: null,
        fileUrl: null,
        mimeType: null,
        isDelete: 0,
        isRead: 0,
        status: "pending",
        retryBatchId: batchId,
        retryText: text,
        retryFiles: files,
      });
    }
    files.forEach((file, index) => {
      optimistic.push({
        id: -(Date.now() + index + 1),
        localId: `${batchId}:file:${index}`,
        senderId: userId,
        text: null,
        time: new Date().toISOString(),
        fileName: file.name,
        fileUrl: null,
        mimeType: file.type || "application/octet-stream",
        isDelete: 0,
        isRead: 0,
        status: "pending",
        retryBatchId: batchId,
        retryText: text,
        retryFiles: files,
      });
    });
    setMessages((current) => [...current, ...optimistic]);
    setSending(true);
    try {
      const result = await sendMessageApi({ chatId, message: text, files });
      if (!result.success) throw new Error(result.message);
      await loadMessages();
    } catch {
      setMessages((current) =>
        current.map((item) =>
          item.retryBatchId === batchId ? { ...item, status: "failed" } : item,
        ),
      );
      toast.error("ارسال پیام با خطا مواجه شد؛ امکان تلاش مجدد وجود دارد");
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = () => {
    const currentText = message.trim();
    const files = [...selectedFiles];
    if ((!currentText && files.length === 0) || sending) return;
    const batchId = `${Date.now()}-${Math.random()}`;
    setMessage("");
    setSelectedFiles([]);
    void sendPayload(currentText, files, batchId);
  };

  const retryMessage = (item: LocalMessage) => {
    if (!item.retryBatchId || sending) return;
    setMessages((current) => current.filter((messageItem) => messageItem.retryBatchId !== item.retryBatchId));
    void sendPayload(item.retryText ?? "", item.retryFiles ?? [], item.retryBatchId);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!validateFiles(files)) return;
    setSelectedFiles(files);
  };

  const handleDelete = async (messageId: number) => {
    try {
      const result = await deleteMessageApi(messageId, "both", userId);
      if (!result.success) throw new Error();
      setMessages((current) => current.filter((item) => item.id !== messageId));
    } catch {
      toast.error("حذف پیام با خطا مواجه شد");
    }
  };

  const saveEdit = async () => {
    const text = editText.trim();
    if (editingId === null || !text) return;
    try {
      const result = await updateMessage(editingId, text);
      if (!result.success) throw new Error();
      setMessages((current) => current.map((item) => (item.id === editingId ? { ...item, text } : item)));
      setEditingId(null);
      setEditText("");
    } catch {
      toast.error("ویرایش پیام با خطا مواجه شد");
    }
  };

  const handleDownload = async (fileUrl: string, fileName: string | null) => {
    try {
      const blob = await downloadFile(fileUrl);
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName || "attachment";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      toast.error("دانلود فایل با خطا مواجه شد");
    }
  };

  return (
    <div className="h-[85vh] w-full flex flex-col">
      <div className="shrink-0 sticky top-0 z-10">
        <ChatHeader userName={receiverName || "کاربر"} onBack={closeChat} />
      </div>
      <div className="flex-1 bg-muted/50 overflow-y-auto px-3 py-2">
        <div className="flex flex-col gap-3">
          {loadingMessages ? (
            <p className="p-6 text-center text-primary">در حال بارگذاری پیام‌ها...</p>
          ) : messages.length === 0 ? (
            <p className="p-6 text-center text-primary">هنوز پیامی ارسال نشده است</p>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderId === userId;
              const isDeleted = msg.isDelete === 1;
              return (
                <div key={msg.localId ?? msg.id} className={`group relative flex w-full ${isMine ? "justify-start" : "justify-end"}`}>
                  <div className={`relative flex flex-col max-w-[75%] rounded-t-xl px-3 py-2 ${isMine ? "bg-primary text-white rounded-bl-xl" : "bg-muted rounded-br-xl"} ${msg.status === "pending" ? "opacity-70" : ""}`}>
                    {isDeleted ? (
                      <p className="italic opacity-60 text-sm">پیام حذف شد</p>
                    ) : editingId === msg.id && msg.text ? (
                      <div className="flex flex-col gap-2 w-full">
                        <textarea
                          className="w-full text-sm bg-white/10 border border-white/30 focus:border-white/50 rounded-xl px-3 py-2.5 resize-none outline-none placeholder:text-white/50 min-h-[52px]"
                          value={editText}
                          onChange={(event) => setEditText(event.target.value)}
                          rows={2}
                          autoFocus
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.shiftKey) {
                              event.preventDefault();
                              void saveEdit();
                            }
                            if (event.key === "Escape") {
                              setEditingId(null);
                              setEditText("");
                            }
                          }}
                        />
                        <div className="flex items-center justify-end gap-3 text-xs">
                          <button onClick={() => setEditingId(null)} className="px-4 py-1.5 bg-red-400 hover:bg-red-300 text-white/70 hover:text-white rounded-xl cursor-pointer">انصراف</button>
                          <button onClick={() => void saveEdit()} className="px-5 py-1.5 bg-white text-primary hover:bg-white/80 font-medium rounded-xl cursor-pointer">ذخیره تغییرات</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {msg.text && <p className="text-sm sm:text-base break-words">{msg.text}</p>}
                        {msg.fileName && (
                          <div className="mt-2 flex flex-col gap-2 rounded-lg border border-white/20 px-3 py-2 text-sm">
                            {previewUrls[msg.id] && <img src={previewUrls[msg.id]} alt={msg.fileName} className="max-h-40 max-w-full rounded object-contain" />}
                            <button type="button" onClick={() => msg.fileUrl && void handleDownload(msg.fileUrl, msg.fileName)} disabled={!msg.fileUrl || msg.status === "pending"} className="flex items-center gap-2 text-right hover:opacity-80 disabled:opacity-60">
                              <span className="text-lg">{getFileIcon(msg.mimeType)}</span>
                              <span className="break-all">{msg.fileName}</span>
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    <span className="text-xs opacity-70 font-light mt-1">
                      {new Date(msg.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {msg.status === "failed" && (
                      <button type="button" onClick={() => retryMessage(msg)} className="mt-1 flex items-center gap-1 text-xs text-red-400 hover:text-red-300 cursor-pointer">
                        <FaRedo /> تلاش مجدد
                      </button>
                    )}
                    {isMine && !isDeleted && msg.status !== "pending" && msg.id > 0 && (
                      <div className="absolute top-1/2 -translate-y-1/2 -left-12 flex gap-2 opacity-0 group-hover:opacity-100 transition-all">
                        <button onClick={() => void handleDelete(msg.id)} className="text-red-400 hover:text-red-300 cursor-pointer" aria-label="حذف پیام"><FaTrash /></button>
                        {msg.text && <button onClick={() => { setEditingId(msg.id); setEditText(msg.text ?? ""); }} className="text-primary/80 hover:text-primary cursor-pointer" aria-label="ویرایش پیام"><FaEdit /></button>}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>
      </div>
      <div className="border-t border-border p-3 bg-background">
        {selectedFiles.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {selectedFiles.map((file, index) => (
              <div key={`${file.name}-${index}`} className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
                {getFileIcon(file.type)}
                <span className="max-w-[140px] truncate">{file.name}</span>
                <button onClick={() => setSelectedFiles((current) => current.filter((_, i) => i !== index))} className="text-red-400 hover:text-red-500 cursor-pointer" aria-label="حذف فایل">✕</button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center gap-2">
          <div className="flex items-end flex-1 gap-2 rounded-2xl border border-border bg-muted/70 px-3 py-2 focus-within:ring-2 focus-within:ring-primary/30 transition">
            <button onClick={handleSendMessage} disabled={sending || (!message.trim() && selectedFiles.length === 0)} className="shrink-0 p-2.5 rounded-xl bg-primary text-white hover:scale-105 active:scale-95 transition disabled:opacity-50 cursor-pointer" aria-label="ارسال پیام"><FaPaperPlane className="text-sm" /></button>
            <textarea rows={1} value={message} onChange={(event) => setMessage(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); handleSendMessage(); } }} placeholder="پیام خود را بنویسید..." className="flex-1 resize-none bg-transparent outline-none text-sm text-primary placeholder:text-primary/60 max-h-32 overflow-y-auto py-2" />
          </div>
          <input type="file" multiple hidden ref={fileInputRef} onChange={handleFileChange} accept=".jpg,.jpeg,.png,.pdf,.txt,image/jpeg,image/png,application/pdf,text/plain" />
          <button onClick={() => fileInputRef.current?.click()} className="shrink-0 p-3 rounded-xl border border-border bg-muted hover:bg-muted/80 transition text-primary cursor-pointer" aria-label="افزودن فایل"><FaPaperclip className="text-lg" /></button>
        </div>
      </div>
    </div>
  );
};

export default ChatPanel;
