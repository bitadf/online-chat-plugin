import { create } from "zustand";

interface SelectedChat {
  chatId: string;
  receiverId: number;
  receiverName: string;
  role?: string;
}

interface ChatStore {
  open: boolean;

  selectedChat: SelectedChat | null;

  setOpen: (
    value: boolean
  ) => void;

  openChat: (
    chat: SelectedChat
  ) => void;

  closeChat: () => void;
}

export const useChatStore =
  create<ChatStore>((set) => ({
    open: false,

    selectedChat: null,

    setOpen: (open) =>
      set({ open }),

    openChat: (chat) =>
      set({
        open: true,
        selectedChat: chat,
      }),

  closeChat: () =>
      set({
        open: true,
        selectedChat: null,
      }),
  }));
