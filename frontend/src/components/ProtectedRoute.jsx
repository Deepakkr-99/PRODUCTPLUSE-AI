import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import apiClient from "../api/client";

const ProtectedRoute = ({ children }) => {
    const [status, setStatus] = useState("checking"); // checking | auth | unauth

    useEffect(() => {
        let active = true;

        const verifySession = async () => {
            try {
                await apiClient.get("/api/auth/me");
                if (active) setStatus("auth");
            } catch (err) {
                if (!active) return;
                if (err.response?.status === 401) {
                    setStatus("unauth");
                } else {
                    // Let the target page render its own server-connection error banner
                    setStatus("auth");
                }
            }
        };

        verifySession();

        return () => {
            active = false;
        };
    }, []);

    if (status === "checking") {
        return (
            <div className="min-h-screen bg-asphalt flex items-center justify-center text-ink">
                <div className="text-center">
                    <div className="h-10 w-10 border-4 border-line-strong border-t-amber-400 rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-sm text-ink-secondary">Checking session...</p>
                </div>
            </div>
        );
    }

    if (status === "unauth") {
        return <Navigate to="/login" replace />;
    }

    return children;
};

export default ProtectedRoute;
