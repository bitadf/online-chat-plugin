import React from "react";
import { FaTrash } from "react-icons/fa";

interface UserCardProps {
  index: number;
  userName: string;
  role: string;
  onClick?: () => void;
  className?: string;
  onDelete?: () => void;
  deleting?: boolean;
}

const UserCard: React.FC<UserCardProps> = ({
  index,
  userName,
  role,
  onClick,
  className,
  onDelete,
  deleting = false,
}) => {
  const handleDelete = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onDelete?.();
  };

  return (
    <div
      onClick={onClick}
      className={`px-2 py-2 rounded-xl border border-border
        hover:border-primary/60 hover:shadow-2xl
        transition cursor-pointer
        ${
          index % 2 === 0
            ? "bg-muted dark:bg-muted/30"
            : "bg-white/60 dark:bg-black/20"
        }
        ${className ?? ""}`}
    >
      <div className="flex flex-row items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-white font-semibold">
            {userName.charAt(0).toUpperCase()}
          </div>

          <div className="text-right mt-1">
            <p className="text-md font-bold text-primary">{userName}</p>
            <p className="text-xs text-primary/60 mt-0">{role}</p>
          </div>
        </div>

        {onDelete && (
          <button
            type="button"
            aria-label="حذف گفتگو"
            disabled={deleting}
            onClick={handleDelete}
            className="p-2 text-destructive hover:opacity-70 disabled:opacity-50 cursor-pointer"
          >
            <FaTrash />
          </button>
        )}
      </div>
    </div>
  );
};

export default UserCard;