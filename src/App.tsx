/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Bell, 
  Plus, 
  Edit2, 
  Trash2, 
  X, 
  Image as ImageIcon, 
  Lock, 
  ChevronRight,
  Megaphone,
  Clock,
  CheckCircle2,
  AlertCircle,
  Building2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { createClient } from '@supabase/supabase-js';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Supabase configuration
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = (supabaseUrl && supabaseAnonKey) ? createClient(supabaseUrl, supabaseAnonKey) : null;

interface Announcement {
  id: number;
  title: string;
  content: string;
  imageUrl: string | null;
  isPopup: number;
  createdAt: string;
}

export default function App() {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [password, setPassword] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formData, setFormData] = useState({ title: '', content: '', isPopup: false, imageUrl: '' as string | null });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [popupAnnouncements, setPopupAnnouncements] = useState<Announcement[]>([]);
  const [notifications, setNotifications] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    fetchAnnouncements();
    if (!supabase) {
      setupWebSocket();
    }
    return () => wsRef.current?.close();
  }, []);

  const setupWebSocket = () => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}`);
    
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type === 'NEW_ANNOUNCEMENT') {
        const newAnn = message.data;
        setAnnouncements(prev => [newAnn, ...prev]);
        if (newAnn.isPopup) {
          setPopupAnnouncements(prev => [...prev, newAnn]);
        }
        addNotification(`새로운 공지사항: ${newAnn.title}`);
      }
    };

    ws.onclose = () => {
      setTimeout(setupWebSocket, 3000);
    };

    wsRef.current = ws;
  };

  const addNotification = (msg: string) => {
    setNotifications(prev => [...prev, msg]);
    setTimeout(() => {
      setNotifications(prev => prev.filter(m => m !== msg));
    }, 5000);
  };

  const fetchAnnouncements = async () => {
    setLoading(true);
    try {
      if (supabase) {
        const { data, error } = await supabase
          .from('announcements')
          .select('*')
          .order('createdAt', { ascending: false });
        
        if (error) throw error;
        setAnnouncements(data || []);
        setPopupAnnouncements((data || []).filter(a => a.isPopup === 1));
      } else {
        const res = await fetch('/api/announcements');
        const data = await res.json();
        setAnnouncements(data);
        setPopupAnnouncements(data.filter((a: Announcement) => a.isPopup === 1));
      }
    } catch (err) {
      console.error('Failed to fetch', err);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === '0070') {
      setIsAdmin(true);
      setShowLogin(false);
      setPassword('');
    } else {
      alert('비밀번호가 틀렸습니다.');
    }
  };

  const uploadImageToSupabase = async (file: File) => {
    if (!supabase) return null;
    const fileExt = file.name.split('.').pop();
    const fileName = `${Math.random()}.${fileExt}`;
    const filePath = `announcements/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('images')
      .upload(filePath, file);

    if (uploadError) throw uploadError;

    const { data } = supabase.storage
      .from('images')
      .getPublicUrl(filePath);

    return data.publicUrl;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (supabase) {
        let imageUrl = formData.imageUrl;
        if (selectedFile) {
          imageUrl = await uploadImageToSupabase(selectedFile);
        }

        if (editingId) {
          const { error } = await supabase
            .from('announcements')
            .update({
              title: formData.title,
              content: formData.content,
              isPopup: formData.isPopup ? 1 : 0,
              imageUrl
            })
            .eq('id', editingId);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('announcements')
            .insert([{
              title: formData.title,
              content: formData.content,
              isPopup: formData.isPopup ? 1 : 0,
              imageUrl
            }]);
          if (error) throw error;
        }
      } else {
        const data = new FormData();
        data.append('title', formData.title);
        data.append('content', formData.content);
        data.append('isPopup', formData.isPopup ? '1' : '0');
        data.append('password', '0070');
        if (formData.imageUrl) {
          data.append('imageUrl', formData.imageUrl);
        }
        if (selectedFile) {
          data.append('image', selectedFile);
        }

        const url = editingId ? `/api/announcements/${editingId}` : '/api/announcements';
        const method = editingId ? 'PUT' : 'POST';

        const res = await fetch(url, { method, body: data });
        if (!res.ok) throw new Error('Failed to submit');
      }

      await fetchAnnouncements();
      setShowForm(false);
      setEditingId(null);
      setFormData({ title: '', content: '', isPopup: false, imageUrl: null });
      setSelectedFile(null);
    } catch (err) {
      console.error('Submit failed', err);
      alert('등록에 실패했습니다. 설정을 확인해주세요.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('정말 삭제하시겠습니까?')) return;
    try {
      if (supabase) {
        const { error } = await supabase
          .from('announcements')
          .delete()
          .eq('id', id);
        if (error) throw error;
      } else {
        const res = await fetch(`/api/announcements/${id}?password=0070`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed');
      }
      fetchAnnouncements();
    } catch (err) {
      console.error('Delete failed', err);
    }
  };

  const startEdit = (ann: Announcement) => {
    setEditingId(ann.id);
    setFormData({ title: ann.title, content: ann.content, isPopup: ann.isPopup === 1, imageUrl: ann.imageUrl });
    setShowForm(true);
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1A1A1A] font-sans">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-md border-b border-gray-100">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-gray-900 rounded-lg flex items-center justify-center text-white shadow-sm">
              <Building2 size={18} />
            </div>
            <h1 className="text-lg font-black tracking-tighter text-gray-900">
              포레나 제주중문
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline-block text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full border border-emerald-100 uppercase tracking-wider">
                  Admin
                </span>
                <button 
                  onClick={() => setShowForm(true)}
                  className="w-10 h-10 flex items-center justify-center bg-gray-900 text-white rounded-full hover:bg-gray-800 transition-all shadow-lg active:scale-90"
                >
                  <Plus size={20} />
                </button>
                <button 
                  onClick={() => setIsAdmin(false)}
                  className="text-xs font-bold text-gray-400 hover:text-gray-900 px-2"
                >
                  로그아웃
                </button>
              </div>
            ) : (
              <button 
                onClick={() => setShowLogin(true)}
                className="w-10 h-10 flex items-center justify-center text-gray-400 hover:text-gray-900 transition-colors"
              >
                <Lock size={18} />
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 pb-24">
        {/* Banner / Stats - Optimized for Mobile */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-8">
          <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-col gap-2">
            <div className="w-8 h-8 bg-indigo-50 rounded-lg flex items-center justify-center text-indigo-600">
              <Megaphone size={16} />
            </div>
            <div>
              <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">전체 공지</p>
              <p className="text-xl font-black">{announcements.length}</p>
            </div>
          </div>
          <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-col gap-2">
            <div className="w-8 h-8 bg-amber-50 rounded-lg flex items-center justify-center text-amber-600">
              <Bell size={16} />
            </div>
            <div>
              <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">팝업 공지</p>
              <p className="text-xl font-black">{announcements.filter(a => a.isPopup).length}</p>
            </div>
          </div>
          <div className="col-span-2 sm:col-span-1 bg-indigo-600 p-4 rounded-2xl shadow-md shadow-indigo-100 flex items-center justify-between sm:flex-col sm:items-start sm:gap-2 text-white">
            <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-1">
              <div className="w-8 h-8 bg-white/20 rounded-lg flex items-center justify-center">
                <Clock size={16} />
              </div>
              <div>
                <p className="text-[10px] text-white/60 font-bold uppercase tracking-wider">최근 업데이트</p>
                <p className="text-sm font-bold">
                  {announcements.length > 0 
                    ? format(new Date(announcements[0].createdAt), 'MM/dd HH:mm')
                    : '-'}
                </p>
              </div>
            </div>
            <ChevronRight size={20} className="text-white/40 sm:hidden" />
          </div>
        </div>

        {/* Announcement List */}
        <div className="space-y-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-black flex items-center gap-2 text-gray-900">
              <div className="w-1 h-4 bg-indigo-600 rounded-full" />
              최신 공지사항
            </h2>
          </div>
          
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-gray-400">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-indigo-600 mb-4"></div>
              <p className="text-sm">불러오는 중...</p>
            </div>
          ) : announcements.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-gray-200">
              <AlertCircle size={40} className="mx-auto text-gray-200 mb-3" />
              <p className="text-sm text-gray-400 font-medium">등록된 공지사항이 없습니다.</p>
            </div>
          ) : (
            <div className="grid gap-4">
              {announcements.map((ann) => (
                <motion.div 
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  key={ann.id}
                  className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden active:scale-[0.99] transition-all group"
                >
                  {ann.imageUrl && (
                    <div className="w-full aspect-video overflow-hidden bg-gray-50">
                      <img 
                        src={ann.imageUrl} 
                        alt={ann.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <div className="p-5">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        {ann.isPopup === 1 && (
                          <span className="text-[9px] font-black bg-amber-500 text-white px-1.5 py-0.5 rounded uppercase tracking-tighter">
                            HOT
                          </span>
                        )}
                        <span className="text-[10px] font-bold text-gray-300">
                          {format(new Date(ann.createdAt), 'yyyy.MM.dd', { locale: ko })}
                        </span>
                      </div>
                      {isAdmin && (
                        <div className="flex gap-1">
                          <button 
                            onClick={() => startEdit(ann)}
                            className="p-2 text-gray-400 hover:text-indigo-600 bg-gray-50 rounded-xl transition-colors"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button 
                            onClick={() => handleDelete(ann.id)}
                            className="p-2 text-gray-400 hover:text-red-600 bg-gray-50 rounded-xl transition-colors"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                    <h3 className="text-lg font-black mb-2 text-gray-900 leading-tight">
                      {ann.title}
                    </h3>
                    <p className="text-sm text-gray-500 leading-relaxed whitespace-pre-wrap line-clamp-3">
                      {ann.content}
                    </p>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Popups - Full Screen Mobile Optimized */}
      <AnimatePresence>
        {popupAnnouncements.map((ann, idx) => (
          <motion.div 
            key={`popup-${ann.id}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-black/60 backdrop-blur-sm"
            style={{ zIndex: 100 + idx }}
          >
            <motion.div 
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              className="bg-white rounded-t-[2.5rem] sm:rounded-[2.5rem] shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="p-4 border-b border-gray-100 flex items-center justify-center relative">
                <div className="w-12 h-1.5 bg-gray-200 rounded-full sm:hidden absolute top-3" />
                <div className="flex items-center gap-2 mt-2 sm:mt-0">
                  <div className="w-2 h-2 bg-amber-500 rounded-full animate-pulse" />
                  <span className="text-[10px] font-black text-amber-600 uppercase tracking-widest">중요 공지사항</span>
                </div>
                <button 
                  onClick={() => setPopupAnnouncements(prev => prev.filter(p => p.id !== ann.id))}
                  className="absolute right-4 p-2 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="p-6 overflow-y-auto">
                {ann.imageUrl && (
                  <img 
                    src={ann.imageUrl} 
                    alt={ann.title}
                    className="w-full aspect-square object-cover rounded-3xl mb-6 shadow-sm"
                  />
                )}
                <h3 className="text-2xl font-black mb-4 text-gray-900 leading-tight">{ann.title}</h3>
                <p className="text-base text-gray-600 leading-relaxed whitespace-pre-wrap">
                  {ann.content}
                </p>
              </div>
              <div className="p-6 pt-2">
                <button 
                  onClick={() => setPopupAnnouncements(prev => prev.filter(p => p.id !== ann.id))}
                  className="w-full py-5 bg-indigo-600 text-white text-lg font-black rounded-2xl hover:bg-indigo-700 transition-all active:scale-[0.98] shadow-xl shadow-indigo-100"
                >
                  확인했습니다
                </button>
              </div>
            </motion.div>
          </motion.div>
        ))}
      </AnimatePresence>

      {/* Notifications - Mobile Bottom Center */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] w-full max-w-xs px-4 flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {notifications.map((msg, i) => (
            <motion.div
              key={`notif-${i}`}
              initial={{ opacity: 0, y: 20, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-gray-900/95 backdrop-blur text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 border border-white/10 pointer-events-auto"
            >
              <div className="w-8 h-8 bg-indigo-500 rounded-full flex items-center justify-center shrink-0">
                <Bell size={14} />
              </div>
              <p className="text-xs font-bold leading-tight">{msg}</p>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Login Modal - Mobile Optimized */}
      <AnimatePresence>
        {showLogin && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-white/90 backdrop-blur-2xl"
          >
            <div className="bg-white rounded-[2.5rem] shadow-2xl border border-gray-100 p-8 max-w-sm w-full">
              <div className="text-center mb-8">
                <div className="w-14 h-14 bg-gray-50 rounded-2xl flex items-center justify-center mx-auto mb-4 text-gray-400">
                  <Lock size={24} />
                </div>
                <h2 className="text-xl font-black text-gray-900">관리자 로그인</h2>
                <p className="text-xs text-gray-400 mt-2 font-medium">비밀번호를 입력해주세요</p>
              </div>
              <form onSubmit={handleLogin} className="space-y-6">
                <input 
                  type="password" 
                  autoFocus
                  inputMode="numeric"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-6 py-4 bg-gray-50 border border-gray-100 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-center text-2xl font-black tracking-[0.5em]"
                  placeholder="••••"
                />
                <div className="grid grid-cols-2 gap-3">
                  <button 
                    type="button"
                    onClick={() => setShowLogin(false)}
                    className="py-4 text-gray-400 text-sm font-bold hover:bg-gray-50 rounded-2xl transition-colors"
                  >
                    취소
                  </button>
                  <button 
                    type="submit"
                    className="py-4 bg-indigo-600 text-white text-sm font-black rounded-2xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
                  >
                    확인
                  </button>
                </div>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Admin Form Modal - Full Screen Mobile Optimized */}
      <AnimatePresence>
        {showForm && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-6 bg-black/60 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              className="bg-white rounded-t-[2.5rem] sm:rounded-[2.5rem] shadow-2xl w-full max-w-2xl overflow-hidden max-h-[95vh] flex flex-col"
            >
              <div className="p-4 border-b border-gray-100 flex items-center justify-center relative">
                <div className="w-12 h-1.5 bg-gray-200 rounded-full sm:hidden absolute top-3" />
                <h2 className="text-base font-black mt-2 sm:mt-0">
                  {editingId ? '공지사항 수정' : '새 공지사항 작성'}
                </h2>
                <button 
                  onClick={() => {
                    setShowForm(false);
                    setEditingId(null);
                    setFormData({ title: '', content: '', isPopup: false, imageUrl: null });
                    setSelectedFile(null);
                  }}
                  className="absolute right-4 p-2 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">제목</label>
                  <input 
                    required
                    type="text" 
                    value={formData.title}
                    onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                    className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-sm font-bold"
                    placeholder="공지 제목을 입력하세요"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">내용</label>
                  <textarea 
                    required
                    rows={5}
                    value={formData.content}
                    onChange={(e) => setFormData(prev => ({ ...prev, content: e.target.value }))}
                    className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none transition-all resize-none text-sm font-medium leading-relaxed"
                    placeholder="공지 내용을 상세히 입력하세요"
                  />
                </div>
                <div className="grid grid-cols-1 gap-5">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest ml-1">이미지 첨부</label>
                    <div className="relative group">
                      <input 
                        type="file" 
                        accept="image/*"
                        onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                        className="absolute inset-0 opacity-0 cursor-pointer z-10"
                      />
                      <div className="w-full px-5 py-4 bg-gray-50 border border-gray-100 rounded-2xl flex items-center gap-3 text-gray-500 group-hover:bg-gray-100 transition-colors">
                        <ImageIcon size={18} className="text-indigo-500" />
                        <span className="text-xs font-bold truncate">
                          {selectedFile ? selectedFile.name : '이미지 선택 (선택사항)'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <label className="flex items-center gap-3 cursor-pointer group bg-gray-50 px-5 py-4 rounded-2xl border border-gray-100 w-full active:bg-gray-100 transition-colors">
                    <input 
                      type="checkbox" 
                      checked={formData.isPopup}
                      onChange={(e) => setFormData(prev => ({ ...prev, isPopup: e.target.checked }))}
                      className="w-5 h-5 rounded-lg border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-xs font-bold text-gray-700">팝업 공지로 띄우기</span>
                  </label>
                </div>
                <div className="pt-4 pb-2">
                  <button 
                    type="submit"
                    className="w-full py-5 bg-indigo-600 text-white text-base font-black rounded-2xl hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 active:scale-[0.98]"
                  >
                    {editingId ? '수정 완료' : '공지사항 등록'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
