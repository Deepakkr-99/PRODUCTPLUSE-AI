const NoticeAlert = ({ notice, type = "warning", onClose }) => {
    if (!notice) return null;

    let styleClass = "bg-amber-500/10 border-amber-500/30 text-amber-300";

    if (type === "error") {
        styleClass = "bg-red-500/10 border-red-500/30 text-red-300";
    } else if (type === "success") {
        styleClass = "bg-sky-500/10 border-sky-500/30 text-sky-300";
    }

    return (
        <div className={`mb-6 flex items-center justify-between gap-3 border rounded-xl px-4 py-3 ${styleClass}`}>
            <p className="text-sm leading-relaxed">
                {notice}
            </p>

            {onClose && (
                <button
                    onClick={onClose}
                    className="text-lg opacity-80 hover:opacity-100 shrink-0 px-1 transition"
                    aria-label="Close notification"
                >
                    ×
                </button>
            )}
        </div>
    );
};

export default NoticeAlert;
