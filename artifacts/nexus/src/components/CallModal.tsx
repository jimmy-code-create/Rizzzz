import { useEffect, useRef, useState, useCallback } from "react";
import { PhoneOff, Mic, MicOff, Video, VideoOff, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/Avatar";

interface CallModalProps {
  conversationId: number;
  otherUser: { id: string; displayName?: string | null; username?: string; avatarUrl?: string | null };
  callType: "voice" | "video";
  mode: "caller" | "callee";
  incomingOffer?: { sdp: string; type: RTCSdpType; callerName: string; callType: "voice" | "video" };
  onClose: () => void;
}

const ICE_SERVERS = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];

export function CallModal({ conversationId, otherUser, callType: initialCallType, mode, incomingOffer, onClose }: CallModalProps) {
  const [status, setStatus] = useState<"ringing" | "connecting" | "connected" | "ended">(mode === "callee" ? "ringing" : "connecting");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(initialCallType === "video");
  const [callType] = useState(incomingOffer?.callType ?? initialCallType);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const candidatePollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const answerPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastCandidateTs = useRef(0);

  const stopAll = useCallback(() => {
    if (candidatePollRef.current) clearInterval(candidatePollRef.current);
    if (answerPollRef.current) clearInterval(answerPollRef.current);
    localStreamRef.current?.getTracks().forEach(t => t.stop());
    pcRef.current?.close();
  }, []);

  const sendCandidate = useCallback(async (candidate: RTCIceCandidate) => {
    await fetch(`/api/calls/candidate`, {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex }),
    });
  }, [conversationId]);

  const pollCandidates = useCallback(() => {
    candidatePollRef.current = setInterval(async () => {
      const r = await fetch(`/api/calls/candidates/${conversationId}?after=${lastCandidateTs.current}`, { credentials: "include" });
      const { candidates } = await r.json();
      for (const c of candidates) {
        if (c.timestamp > lastCandidateTs.current) lastCandidateTs.current = c.timestamp;
        try { await pcRef.current?.addIceCandidate(new RTCIceCandidate({ candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex })); } catch {}
      }
    }, 1500);
  }, [conversationId]);

  const startCall = useCallback(async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: callType === "video" });
    localStreamRef.current = stream;
    if (localVideoRef.current) { localVideoRef.current.srcObject = stream; }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcRef.current = pc;
    stream.getTracks().forEach(t => pc.addTrack(t, stream));

    pc.ontrack = (e) => {
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = e.streams[0];
      setStatus("connected");
    };
    pc.onicecandidate = (e) => { if (e.candidate) sendCandidate(e.candidate); };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    await fetch("/api/calls/offer", {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, sdp: offer.sdp, type: offer.type, callType }),
    });

    pollCandidates();

    answerPollRef.current = setInterval(async () => {
      const r = await fetch(`/api/calls/answer/${conversationId}`, { credentials: "include" });
      const { answer } = await r.json();
      if (answer && pc.signalingState === "have-local-offer") {
        await pc.setRemoteDescription(new RTCSessionDescription({ type: answer.type, sdp: answer.sdp }));
        if (answerPollRef.current) clearInterval(answerPollRef.current);
      }
    }, 1500);
  }, [callType, conversationId, sendCandidate, pollCandidates]);

  const acceptCall = useCallback(async () => {
    if (!incomingOffer) return;
    setStatus("connecting");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: callType === "video" });
    localStreamRef.current = stream;
    if (localVideoRef.current) { localVideoRef.current.srcObject = stream; }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcRef.current = pc;
    stream.getTracks().forEach(t => pc.addTrack(t, stream));

    pc.ontrack = (e) => {
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = e.streams[0];
      setStatus("connected");
    };
    pc.onicecandidate = (e) => { if (e.candidate) sendCandidate(e.candidate); };

    await pc.setRemoteDescription(new RTCSessionDescription({ type: incomingOffer.type, sdp: incomingOffer.sdp }));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    await fetch("/api/calls/answer", {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId, sdp: answer.sdp, type: answer.type }),
    });

    pollCandidates();
  }, [callType, conversationId, incomingOffer, sendCandidate, pollCandidates]);

  useEffect(() => {
    if (mode === "caller") startCall();
    return () => stopAll();
  }, []);

  const hangUp = useCallback(async () => {
    stopAll();
    await fetch(`/api/calls/offer/${conversationId}`, { method: "DELETE", credentials: "include" });
    setStatus("ended");
    setTimeout(onClose, 800);
  }, [stopAll, conversationId, onClose]);

  const toggleMic = () => {
    localStreamRef.current?.getAudioTracks().forEach(t => { t.enabled = !t.enabled; });
    setMicOn(p => !p);
  };

  const toggleCam = () => {
    localStreamRef.current?.getVideoTracks().forEach(t => { t.enabled = !t.enabled; });
    setCamOn(p => !p);
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 backdrop-blur-md">
      {/* Remote video background */}
      {callType === "video" && (
        <video ref={remoteVideoRef} autoPlay playsInline className="absolute inset-0 w-full h-full object-cover opacity-80" />
      )}

      {/* Overlay content */}
      <div className="relative z-10 flex flex-col items-center gap-6 p-8 text-white text-center">
        <div className={cn("rounded-full border-4 p-1", status === "connected" ? "border-green-500 animate-pulse" : "border-white/30")}>
          <Avatar src={otherUser?.avatarUrl} name={otherUser?.displayName || otherUser?.username || "User"} size="xl" />
        </div>
        <div>
          <p className="text-2xl font-black">{otherUser?.displayName || otherUser?.username}</p>
          <p className="text-sm text-white/60 mt-1">
            {status === "ringing" ? "Incoming call…" : status === "connecting" ? "Connecting…" : status === "connected" ? "Connected" : "Call ended"}
          </p>
        </div>

        {/* Local video pip */}
        {callType === "video" && (
          <div className="absolute top-4 right-4 w-24 h-32 rounded-2xl overflow-hidden border-2 border-white/20 bg-black shadow-xl">
            <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          </div>
        )}

        {/* Action buttons */}
        <div className="flex items-center gap-5 mt-4">
          {status === "ringing" ? (
            <>
              <button onClick={hangUp} className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-xl transition-all active:scale-90">
                <PhoneOff className="w-7 h-7" />
              </button>
              <button onClick={acceptCall} className="w-16 h-16 rounded-full bg-green-500 hover:bg-green-600 flex items-center justify-center shadow-xl transition-all active:scale-90">
                <Phone className="w-7 h-7" />
              </button>
            </>
          ) : (
            <>
              <button onClick={toggleMic} className={cn("w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-90", micOn ? "bg-white/20 hover:bg-white/30" : "bg-red-500 hover:bg-red-600")}>
                {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
              </button>
              {callType === "video" && (
                <button onClick={toggleCam} className={cn("w-12 h-12 rounded-full flex items-center justify-center transition-all active:scale-90", camOn ? "bg-white/20 hover:bg-white/30" : "bg-red-500 hover:bg-red-600")}>
                  {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
                </button>
              )}
              <button onClick={hangUp} className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 flex items-center justify-center shadow-xl transition-all active:scale-90">
                <PhoneOff className="w-7 h-7" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
