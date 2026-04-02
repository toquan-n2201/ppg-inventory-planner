import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { GoogleGenAI } from "@google/genai";
import Markdown from 'react-markdown';
import { 
  AlertCircle, CheckCircle2, Package, CalendarDays, 
  Download, Sparkles, X, Loader2, Plus, ShoppingCart, Trash2, CalendarOff, Eye, EyeOff, ChevronLeft, ChevronRight, Camera, Lock, Unlock, Menu, Languages, User, Users, LogOut, LogIn, Check
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { 
  db, auth, googleProvider, signInWithPopup, signOut, onAuthStateChanged, 
  collection, doc, setDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, 
  User as FirebaseUser 
} from './firebase';

// --- ERROR HANDLING ---
enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// --- TABLE INPUT COMPONENT ---
const TableInput = ({ value, onSave, className, disabled, type = "text", placeholder = "" }: any) => {
  const [localValue, setLocalValue] = useState<string | number>(value);
  
  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleBlur = () => {
    if (localValue !== value) {
      onSave(localValue);
    }
  };

  return (
    <input
      type={type}
      value={localValue}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => setLocalValue(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};

// --- ERROR BOUNDARY ---
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: any }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      let errorMessage = "Đã có lỗi xảy ra. Vui lòng tải lại trang.";
      try {
        const parsed = JSON.parse(this.state.error.message);
        if (parsed.error && parsed.error.includes("insufficient permissions")) {
          errorMessage = "Bạn không có quyền thực hiện thao tác này. Vui lòng đăng nhập.";
        }
      } catch (e) {
        // Not a JSON error
      }
      return (
        <div className="flex flex-col items-center justify-center min-h-screen p-4 bg-red-50">
          <AlertCircle className="w-16 h-16 text-red-500 mb-4" />
          <h1 className="text-xl font-bold text-red-700 mb-2">Lỗi Hệ Thống</h1>
          <p className="text-red-600 text-center mb-4">{errorMessage}</p>
          <button 
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
          >
            Tải lại trang
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// --- TYPES ---
interface UserAccount {
  id: string;
  username: string;
  password?: string;
  role: 'admin' | 'user';
  displayName?: string;
  createdAt?: string;
}

interface InventoryItem {
  id: string;
  name: string;
  stock: number;
  safeStock: number;
  onOrder: number;
  leadTime: number;
  material?: string;
}

type Language = 'vi' | 'en' | 'ko';

const translations = {
  vi: {
    title: "Hệ thống Quản lý Tồn kho PPG - FAB2",
    subtitle: "Nâng cấp: Lịch trình STO hoàn toàn có thể tinh chỉnh thủ công cho từng công đoạn.",
    aiAnalysis: "Phân tích AI",
    exportCsv: "Xuất CSV",
    aiTitle: "Phân tích Chuỗi cung ứng AI",
    aiLoading: "Gemini đang phân tích dữ liệu kho của bạn...",
    nvlCode: "Mã NVL",
    nvlName: "Tên NVL",
    stock: "Tồn kho",
    safeStock: "Tồn an toàn",
    onOrder: "Đang đặt hàng",
    demandLeadTime: "Nhu cầu trong Lead Time",
    daysRemaining: "Số ngày dùng còn lại",
    exhaustionDate: "Ngày cạn kiệt (Giả lập)",
    leadTime: "Lead Time",
    status: "Trạng thái",
    needOrder: "Cần đặt hàng",
    safe: "An toàn",
    calendarTitle: "Lịch Tiêu Hao PPG Dự Kiến",
    productionPlan: "Chi tiết các Lot hàng đang chạy (WIP)",
    addLot: "Thêm Lot",
    addModel: "Thêm Model",
    lotNum: "Số Lot",
    model: "Model",
    input: "Ngày Input",
    output: "Ngày xuất",
    pnl: "PNL",
    ivh: "IVH",
    sto: "STO",
    total1037: "Dự kiến 1037",
    total1010: "Dự kiến 1010",
    actual1037: "Tổng 1037",
    actual1010: "Tổng 1010",
    lotStatus: "Tình trạng",
    currentStatus: "Hiện trạng",
    statusOngoing: "Ongoing",
    statusBuilding: "Building",
    statusTopBot: "Top/Bot",
    statusDone: "Done",
    statusHold: "Hold",
    statusValid: "PPG còn hạn",
    statusExpired: "PPG hết hạn",
    inner1037: "Tiêu hao Inner Layer (1037)",
    numSto2Plus: "Tổng số công đoạn STO",
    schedule: "Lịch trình",
    detail: "Chi tiết",
    stt: "STT",
    delete: "Xóa",
    poTitle: "Bảng Đặt hàng Nguyên vật liệu (PO)",
    specialCalendarTitle: "Quản Lý Lịch Đặc Biệt (Nghỉ/Làm bù)",
    orderDate: "Ngày đặt",
    expectedArrival: "Dự kiến về",
    reason: "Lý do",
    addHoliday: "Thêm lịch",
    holidayType: "Loại",
    holidayOff: "Nghỉ Lễ",
    holidayWork: "Làm bù / Tăng ca",
    unlock: "Mở khóa",
    lock: "Khóa",
    enterPassword: "Nhập mật khẩu để chỉnh sửa",
    wrongPassword: "Mật khẩu không chính xác!",
    loginError: "Liên hệ với Admin-quanth để được hỗ trợ",
    login: "Đăng nhập",
    logout: "Đăng xuất",
    username: "Tài khoản",
    password: "Mật khẩu",
    language: "Ngôn ngữ",
    menu: "Menu hệ thống",
    dashboardTitle: "Bảng Dashboard Cảnh báo (Mô phỏng tương lai)",
    lotDetail: "Lịch trình Chi tiết - Lot:",
    stage: "Công Đoạn",
    consumption: "Tiêu hao (ea)",
    addLotTitle: "Thêm Lot Sản Xuất",
    save: "Lưu Lot",
    cancel: "Hủy",
    scan: "Quét Ảnh",
    scanning: "Đang quét...",
    scanSuccess: "Đã trích xuất dữ liệu!",
    scanError: "Không thể đọc ảnh. Vui lòng thử lại.",
    order: "Đặt",
    arrival: "Về",
    days: "ngày",
    placeholderLot: "VD: L-01",
    placeholderModel: "Mã model...",
    aiPrompt: "Tôi là quản lý kho xưởng FAB2 sản xuất PCB. Dữ liệu mô phỏng tồn kho & nhu cầu thực tế sắp tới: {context}. Hãy đóng vai chuyên gia quản lý chuỗi cung ứng: 1. Đánh giá nhanh rủi ro dựa trên 'Nhu cầu trong Lead time' so với Tồn kho. 2. Đưa ra đề xuất số lượng cần đặt hàng bổ sung ngay lập tức. 3. Viết một báo cáo ngắn gọn để tôi gửi Giám đốc duyệt mua hàng. Trả lời bằng tiếng Việt, súc tích.",
    ocrPrompt: "Trích xuất thông tin lô hàng sản xuất từ ảnh này. Trả về JSON duy nhất với các trường: lotNumber, model, input (YYYY-MM-DD), output (YYYY-MM-DD), pnl (số), qty1037 (số), qty1010 (số). Nếu không thấy trường nào hãy để null hoặc 0. Chỉ trả về JSON, không giải thích.",
    signInGoogle: "Đăng nhập Google",
    signOut: "Đăng xuất",
    notLoggedIn: "Vui lòng đăng nhập để lưu dữ liệu",
    ppgInfoTitle: "Thông tin PPG tồn kho",
    code: "Tên danh mục hàng",
    spec: "Quy cách",
    direction: "Hướng",
    construction: "Cấu trúc",
    material: "Vật liệu",
    unit: "Đơn vị",
    openingStock: "Đầu kỳ",
    received: "Nhập",
    issued: "Xuất kho",
    entryDate: "Ngày nhập kho",
    ppgStatus: "Tình trạng PPG",
    normal: "Bình thường",
    expired: "Hết hạn sử dụng",
    effectiveStock: "Tồn kho khả dụng",
    addBatch: "Thêm lô hàng",
    expiredStock: "Kho PPG hết hạn",
    expiredQty: "SL hết hạn"
  },
  en: {
    title: "PPG Inventory Management System - FAB2",
    subtitle: "Upgrade: STO schedule can be fully manually adjusted for each stage.",
    aiAnalysis: "AI Analysis",
    exportCsv: "Export CSV",
    aiTitle: "AI Supply Chain Analysis",
    aiLoading: "Gemini is analyzing your inventory data...",
    nvlCode: "Material Code",
    nvlName: "Material Name",
    stock: "Stock",
    safeStock: "Safe Stock",
    onOrder: "On Order",
    demandLeadTime: "Demand in Lead Time",
    daysRemaining: "Days Remaining",
    exhaustionDate: "Exhaustion Date (Simulated)",
    leadTime: "Lead Time",
    status: "Status",
    needOrder: "Need Order",
    safe: "Safe",
    calendarTitle: "Expected PPG Consumption Calendar",
    productionPlan: "Detailed Production Lots (WIP)",
    addLot: "Add Lot",
    addModel: "Add Model",
    lotNum: "Lot #",
    model: "Model",
    input: "Input Date",
    output: "Output Date",
    pnl: "PNL",
    ivh: "IVH",
    sto: "STO",
    total1037: "Planned 1037",
    total1010: "Planned 1010",
    actual1037: "Total 1037",
    actual1010: "Total 1010",
    lotStatus: "Status",
    currentStatus: "Current Status",
    statusOngoing: "Ongoing",
    statusBuilding: "Building",
    statusTopBot: "Top/Bot",
    statusDone: "Done",
    statusHold: "Hold",
    statusValid: "PPG Valid",
    statusExpired: "PPG Expired",
    inner1037: "Inner Layer Consumption (1037)",
    numSto2Plus: "Total STO Stages",
    schedule: "Schedule",
    detail: "Detail",
    stt: "No.",
    delete: "Delete",
    poTitle: "Material Purchase Order (PO)",
    specialCalendarTitle: "Special Calendar Management (Off/Work)",
    orderDate: "Order Date",
    expectedArrival: "Expected ETA",
    reason: "Reason",
    addHoliday: "Add Event",
    holidayType: "Type",
    holidayOff: "Holiday",
    holidayWork: "Work/Overtime",
    unlock: "Unlock",
    lock: "Lock",
    enterPassword: "Enter password to edit",
    wrongPassword: "Incorrect password!",
    loginError: "Contact Admin-quanth for support",
    login: "Login",
    logout: "Logout",
    username: "Username",
    password: "Password",
    language: "Language",
    menu: "System Menu",
    dashboardTitle: "Dashboard Warning (Future Simulation)",
    lotDetail: "Detailed Schedule - Lot:",
    stage: "Stage",
    consumption: "Consumption (ea)",
    addLotTitle: "Add Production Lot",
    save: "Save Lot",
    cancel: "Cancel",
    scan: "Scan Image",
    scanning: "Scanning...",
    scanSuccess: "Data extracted!",
    scanError: "Could not read image. Please try again.",
    order: "Order",
    arrival: "Arrival",
    days: "days",
    placeholderLot: "Ex: L-01",
    placeholderModel: "Model code...",
    aiPrompt: "I am a warehouse manager at FAB2 PCB factory. Current inventory & upcoming demand simulation data: {context}. Act as a supply chain expert: 1. Quickly assess risks based on 'Demand in Lead time' vs. Stock. 2. Provide specific recommendations for immediate reordering. 3. Write a concise report for me to submit to the Director for purchase approval. Answer in English, concisely.",
    ocrPrompt: "Extract production lot information from this image. Return a single JSON object with fields: lotNumber, model, input (YYYY-MM-DD), output (YYYY-MM-DD), pnl (number), qty1037 (number), qty1010 (number). If a field is missing, use null or 0. Return ONLY JSON, no explanation.",
    signInGoogle: "Sign in with Google",
    signOut: "Sign Out",
    notLoggedIn: "Please sign in to save data",
    ppgInfoTitle: "PPG Inventory Info",
    code: "Item Name",
    spec: "Spec",
    direction: "Direction",
    construction: "Construction",
    material: "Material",
    unit: "Unit",
    openingStock: "Opening",
    received: "Received",
    issued: "Issued",
    entryDate: "Entry Date",
    ppgStatus: "PPG Status",
    normal: "Normal",
    expired: "Expired",
    effectiveStock: "Effective Stock",
    addBatch: "Add Batch",
    expiredStock: "Expired PPG Stock",
    expiredQty: "Exp. Qty"
  },
  ko: {
    title: "PPG 재고 관리 시스템 - FAB2",
    subtitle: "업그레이드: STO 일정은 각 공정별로 완전히 수동 조정이 가능합니다.",
    aiAnalysis: "AI 분석",
    exportCsv: "CSV 내보내기",
    aiTitle: "AI 공급망 분석",
    aiLoading: "Gemini가 재고 데이터를 분석 중입니다...",
    nvlCode: "자재 코드",
    nvlName: "자재 이름",
    stock: "재고",
    safeStock: "안전 재고",
    onOrder: "주문 중",
    demandLeadTime: "리드 타임 내 수요",
    daysRemaining: "남은 일수",
    exhaustionDate: "소진 예정일 (시뮬레이션)",
    leadTime: "리드 타임",
    status: "상태",
    needOrder: "주문 필요",
    safe: "안전",
    calendarTitle: "PPG 예상 소모 달력",
    productionPlan: "상세 생산 로트 (WIP)",
    addLot: "로트 추가",
    addModel: "모델 추가",
    lotNum: "로트 #",
    model: "모델",
    input: "투입 일자",
    output: "출고 일자",
    pnl: "PNL",
    ivh: "IVH",
    sto: "STO",
    total1037: "예상 1037",
    total1010: "예상 1010",
    actual1037: "총 1037",
    actual1010: "총 1010",
    lotStatus: "상태",
    currentStatus: "현재 상태",
    statusOngoing: "Ongoing",
    statusBuilding: "Building",
    statusTopBot: "Top/Bot",
    statusDone: "Done",
    statusHold: "Hold",
    statusValid: "PPG 유효",
    statusExpired: "PPG 만료",
    inner1037: "Inner Layer 소모량 (1037)",
    numSto2Plus: "총 STO 공정 수",
    schedule: "일정",
    detail: "상세",
    stt: "순번",
    delete: "삭제",
    poTitle: "원자재 구매 주문 (PO)",
    specialCalendarTitle: "특별 일정 관리 (휴무/근무)",
    orderDate: "주문 일자",
    expectedArrival: "예상 도착일",
    reason: "사유",
    addHoliday: "일정 추가",
    holidayType: "유형",
    holidayOff: "공휴일",
    holidayWork: "보근/잔업",
    unlock: "잠금 해제",
    lock: "잠금",
    enterPassword: "편집하려면 비밀번호를 입력하세요",
    wrongPassword: "비밀번호가 틀렸습니다!",
    loginError: "지원팀(Admin-quanth)에 문의하세요",
    login: "로그인",
    logout: "로그아웃",
    username: "사용자 이름",
    password: "비밀번호",
    language: "언어",
    menu: "시스템 메뉴",
    dashboardTitle: "대시보드 경고 (미래 시뮬레이션)",
    lotDetail: "상세 일정 - 로트:",
    stage: "공정",
    consumption: "소모량 (ea)",
    addLotTitle: "생산 로트 추가",
    save: "로트 저장",
    cancel: "취소",
    scan: "이미지 스캔",
    scanning: "스캔 중...",
    scanSuccess: "데이터 추출 완료!",
    scanError: "이미지를 읽을 수 없습니다. 다시 시도하십시오.",
    order: "주문",
    arrival: "도착",
    days: "일",
    placeholderLot: "예: L-01",
    placeholderModel: "모델 코드...",
    aiPrompt: "저는 FAB2 PCB 공장의 창고 관리자입니다. 현재 재고 및 향후 수요 시뮬레이션 데이터: {context}. 공급망 전문가로서: 1. 재고 대비 '리드 타임 내 수요'를 기반으로 위험을 신속하게 평가하십시오. 2. 즉시 재주문을 위한 구체적인 권장 사항을 제공하십시오. 3. 구매 승인을 위해 이사님께 제출할 간결한 보고서를 작성하십시오. 한국어로 간결하게 답변하십시오.",
    ocrPrompt: "이 이미지에서 생산 로트 정보를 추출하십시오. lotNumber, model, input (YYYY-MM-DD), output (YYYY-MM-DD), pnl (숫자), qty1037 (숫자), qty1010 (숫자) 필드가 포함된 단일 JSON 개체를 반환합니다. 필드가 누락된 경우 null 또는 0을 사용하십시오. 설명 없이 JSON만 반환하십시오.",
    signInGoogle: "Google로 로그인",
    signOut: "로그아웃",
    notLoggedIn: "데이터를 저장하려면 로그인하세요",
    ppgInfoTitle: "PPG 재고 정보",
    code: "품목 이름",
    spec: "규격",
    direction: "방향",
    construction: "구조",
    material: "재질",
    unit: "단위",
    openingStock: "기초 재고",
    received: "입고",
    issued: "출고",
    entryDate: "입고 일자",
    ppgStatus: "PPG 상태",
    normal: "정상",
    expired: "유효기간 만료",
    effectiveStock: "가용 재고",
    addBatch: "로트 추가",
    expiredStock: "만료된 PPG 재고",
    expiredQty: "만료 수량"
  }
};

interface Lot {
  id: number;
  lotNumber: string;
  model: string;
  input: string;
  output: string;
  pnl: number;
  ivh: number;
  sto: number;
  qty1037: number;
  qty1010: number;
  actual1037?: number;
  actual1010?: number;
  start1037?: string;
  outer1037?: string;
  end1037?: string;
  start1010?: string;
  end1010?: string;
  customDates?: Record<string, string>;
  customPnl?: Record<string, number>;
  customPpgTypes?: Record<string, '1010' | '1037'>;
  lotStatus?: 'Hold' | 'Valid' | 'Expired';
  customStatus?: Record<string, 'Hold' | 'Valid' | 'Expired'>;
  scheduleArray?: any[];
}

// --- INITIAL DATA ---
const initialLots: Lot[] = [
  { id: 1, lotNumber: '01-02', model: 'STO-0724-19240204A-STO-240723-FRAME', input: '30/01/2026', output: '30/03/2026', pnl: 5, ivh: 20, sto: 15, qty1037: 40, qty1010: 14, actual1037: 0, actual1010: 0, start1037: '02/02/2026', outer1037: '05/02/2026', end1037: '07/02/2026', start1010: '10/02/2026', end1010: '-' },
  { id: 2, lotNumber: '01-02', model: 'STO-0923-19250109A-YX010', input: '05/02/2026', output: '03/04/2026', pnl: 5, ivh: 14, sto: 16, qty1037: 25, qty1010: 15, actual1037: 0, actual1010: 0, start1037: '07/02/2026', outer1037: '11/02/2026', end1037: '13/02/2026', start1010: '23/02/2026', end1010: '-' },
  { id: 3, lotNumber: '01-02-03', model: 'STO-260205-19240104B-YX006', input: '05/02/2026', output: '27/03/2026', pnl: 8, ivh: 22, sto: 12, qty1037: 72, qty1010: 11, actual1037: 0, actual1010: 0, start1037: '08/02/2026', outer1037: '13/02/2026', end1037: '23/02/2026', start1010: '25/02/2026', end1010: '-' },
  { id: 4, lotNumber: '71-01', model: 'STO-260205-19240104B-YX006', input: '24/02/2026', output: '07/04/2026', pnl: 3, ivh: 0, sto: 12, qty1037: 27, qty1010: 11, actual1037: 0, actual1010: 0, start1037: '26/02/2026', outer1037: '03/03/2026', end1037: '05/03/2026', start1010: '07/03/2026', end1010: '-' },
  { id: 5, lotNumber: '01-02', model: 'STO-260211-04201-AURORA8KA-A100', input: '11/02/2026', output: '31/03/2026', pnl: 5, ivh: 0, sto: 10, qty1037: 40, qty1010: 9, actual1037: 0, actual1010: 0, start1037: '13/02/2026', outer1037: '25/02/2026', end1037: '27/02/2026', start1010: '02/03/2026', end1010: '-' },
  { id: 6, lotNumber: '01', model: 'STO-STEP14-260304-26625210573M-D1-GAD1621-MLO', input: '04/03/2026', output: '24/03/2026', pnl: 2, ivh: 0, sto: 4, qty1037: 2, qty1010: 3, actual1037: 0, actual1010: 0, start1037: '06/03/2026', outer1037: '10/03/2026', end1037: '12/03/2026', start1010: '14/03/2026', end1010: '-' },
  { id: 7, lotNumber: '01', model: 'STO-STEP14-0923-19250109A-YX010', input: '05/03/2026', output: '24/04/2026', pnl: 3, ivh: 0, sto: 16, qty1037: 15, qty1010: 15, actual1037: 0, actual1010: 0, start1037: '07/03/2026', outer1037: '11/03/2026', end1037: '13/03/2026', start1010: '16/03/2026', end1010: '-' },
  { id: 8, lotNumber: '01', model: 'STO-STEP14-260306-00076H-MLO', input: '09/03/2026', output: '26/03/2026', pnl: 2, ivh: 0, sto: 3, qty1037: 8, qty1010: 2, actual1037: 0, actual1010: 0, start1037: '11/03/2026', outer1037: '14/03/2026', end1037: '16/03/2026', start1010: '18/03/2026', end1010: '-' },
  { id: 9, lotNumber: '01-02-03', model: 'STO-STEP14-260307-15260201A-STO', input: '09/03/2026', output: '23/04/2026', pnl: 9, ivh: 0, sto: 14, qty1037: 54, qty1010: 13, actual1037: 0, actual1010: 0, start1037: '11/03/2026', outer1037: '14/03/2026', end1037: '16/03/2026', start1010: '18/03/2026', end1010: '-' },
  { id: 10, lotNumber: '01', model: 'STO-STEP14-260312-N2494', input: '14/03/2026', output: '30/03/2026', pnl: 2, ivh: 0, sto: 1, qty1037: 12, qty1010: 0, actual1037: 0, actual1010: 0, start1037: '18/03/2026', outer1037: '21/03/2026', end1037: '24/03/2026', start1010: '-', end1010: '-' }
];

const initialInventory = [
  { 
    id: '1037-01', 
    code: 'M-19-P-0.047-01',
    name: '1037', 
    spec: '0.047 (73%)',
    construction: '1037',
    material: 'EM-526B',
    unit: 'EA',
    openingStock: 777,
    received: 0,
    issued: 0,
    stock: 777, 
    safeStock: 1500, 
    onOrder: 0, 
    leadTime: 30, 
    orderDate: '',
    entryDate: '01/01/2025'
  },
  { 
    id: '1037-02', 
    code: 'M-19-P-0.047-01',
    name: '1037', 
    spec: '0.047 (73%)',
    construction: '1037',
    material: 'EM-526B',
    unit: 'EA',
    openingStock: 0,
    received: 1000,
    issued: 0,
    stock: 1000, 
    safeStock: 1500, 
    onOrder: 0, 
    leadTime: 30, 
    orderDate: '',
    entryDate: '01/01/2026'
  },
  { 
    id: '1010-01', 
    code: 'M-19-P-0.028-01',
    name: '1010', 
    spec: '0.028 (79%)',
    construction: '1010',
    material: 'EM-526B',
    unit: 'EA',
    openingStock: 986,
    received: 0,
    issued: 0,
    stock: 986, 
    safeStock: 1500, 
    onOrder: 0, 
    leadTime: 30, 
    orderDate: '',
    entryDate: '01/01/2025'
  },
  { 
    id: '1010-02', 
    code: 'M-19-P-0.028-01',
    name: '1010', 
    spec: '0.028 (79%)',
    construction: '1010',
    material: 'EM-526B',
    unit: 'EA',
    openingStock: 0,
    received: 1000,
    issued: 0,
    stock: 1000, 
    safeStock: 1500, 
    onOrder: 0, 
    leadTime: 30, 
    orderDate: '',
    entryDate: '01/01/2026'
  },
];

const initialHolidays = [
  { id: 1, type: 'OFF', start: '14/02/2026', end: '22/02/2026', desc: 'Nghỉ lễ / Bảo trì xưởng' },
  { id: 2, type: 'WORK', start: '29/03/2026', end: '29/03/2026', desc: 'Tăng ca Chủ Nhật' }
];

// --- DATE HELPER FUNCTIONS ---
const parseDateToJS = (dateStr: string) => {
  if (!dateStr || dateStr === '-') return new Date();
  const [day, month, year] = dateStr.split('/');
  return new Date(Number(year), Number(month) - 1, Number(day));
};

const formatDateToVN = (dateObj: Date) => {
  const d = String(dateObj.getDate()).padStart(2, '0');
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const y = dateObj.getFullYear();
  return `${d}/${m}/${y}`;
};

const addDays = (dateObj: Date, days: number) => {
  const result = new Date(dateObj);
  result.setDate(result.getDate() + days);
  return result;
};

const getLocalYMD = (dateObj: Date) => {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const isExplicitWorkDay = (dateObj: Date, holidays: any[]) => {
  const time = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()).getTime();
  for (const h of holidays) {
    if (h.type !== 'WORK' || !h.start || !h.end) continue;
    const s = parseDateToJS(h.start).getTime();
    const e = parseDateToJS(h.end).getTime();
    if (time >= s && time <= e) return true;
  }
  return false;
};

const isHoliday = (dateObj: Date, holidays: any[]) => {
  const time = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()).getTime();
  if (isExplicitWorkDay(dateObj, holidays)) return false;
  for (const h of holidays) {
    if (h.type !== 'OFF' || !h.start || !h.end) continue;
    const s = parseDateToJS(h.start).getTime();
    const e = parseDateToJS(h.end).getTime();
    if (time >= s && time <= e) return true;
  }
  if (dateObj.getDay() === 0) return true; 
  return false;
};

const getExpiryInfo = (entryDateStr: string, construction: string) => {
  if (!entryDateStr || entryDateStr === '-' || entryDateStr === '') return { status: 'NORMAL', expiryDate: null };
  const entryDate = parseDateToJS(entryDateStr);
  const months = construction === '1037' ? 6 : 3;
  const expiryDate = new Date(entryDate);
  expiryDate.setMonth(expiryDate.getMonth() + months);
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  return {
    status: today > expiryDate ? 'EXPIRED' : 'NORMAL',
    expiryDate: formatDateToVN(expiryDate)
  };
};

const addWorkingDays = (startDateObj: Date, daysToAdd: number, holidays: any[]) => {
  let result = new Date(startDateObj);
  let added = 0;
  while (added < daysToAdd) {
    result.setDate(result.getDate() + 1);
    if (!isHoliday(result, holidays)) {
      added++;
    }
  }
  return result;
};

const getBuildName = (n: number) => {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
};

const calculateExpectedDate = (dateStr: string, leadTimeDays: number) => {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '-';
  date.setDate(date.getDate() + Number(leadTimeDays));
  return formatDateToVN(date);
};

// --- LOT SCHEDULE CALCULATION LOGIC ---
const calculateLotSchedule = (lot: any, holidays: any[]) => {
  const inputDate = parseDateToJS(lot.input);
  const scheduleArray: any[] = [];
  const customDates = lot.customDates || {}; 
  const customPnl = lot.customPnl || {};
  const customPpgTypes = lot.customPpgTypes || {};
  const customStatus = lot.customStatus || {};
  
  let safeInput = new Date(inputDate);
  while(isHoliday(safeInput, holidays)) safeInput.setDate(safeInput.getDate() + 1);

  let start1037Str = lot.start1037 || formatDateToVN(addWorkingDays(safeInput, 2, holidays));
  let start1010Str = lot.start1010 || formatDateToVN(addWorkingDays(safeInput, 9, holidays));
  let end1037Str = lot.end1037 || '-';
  let end1010Str = '-'; 

  let total1037 = 0;
  let total1010 = 0;

  // Logic 1037
  if (lot.pnl > 0) {
    let d2 = parseDateToJS(start1037Str);
    start1037Str = formatDateToVN(d2);

    let d5, d7;
    if (lot.end1037 && lot.end1037 !== '-') {
      d7 = parseDateToJS(lot.end1037);
      
      if (lot.outer1037 && lot.outer1037 !== '') {
        d5 = parseDateToJS(lot.outer1037); 
      } else {
        const midTime = d2.getTime() + (d7.getTime() - d2.getTime()) / 2;
        d5 = new Date(midTime);
        d5.setHours(0, 0, 0, 0); 
        d5.setDate(d5.getDate() + 1); 
        while(isHoliday(d5, holidays)) d5.setDate(d5.getDate() + 1);
        if (d5.getTime() > d7.getTime()) d5 = new Date(d7.getTime());
      }
    } else {
      d5 = addWorkingDays(d2, 4, holidays);
      d7 = addWorkingDays(d2, 5, holidays);
    }
    
    end1037Str = formatDateToVN(d7);

    const pnlInner = customPnl['Inner Layer (Hot Press 1st)'] ?? lot.pnl;
    const pnlOuter = customPnl['Outer Layer (Inner Layer Imaging)'] ?? lot.pnl;
    const pnlSto1 = customPnl['STO1 (BUILD 1ST)'] ?? lot.pnl;

    const typeInner = customPpgTypes['Inner Layer (Hot Press 1st)'] ?? '1037';
    const typeOuter = customPpgTypes['Outer Layer (Inner Layer Imaging)'] ?? '1037';
    const typeSto1 = customPpgTypes['STO1 (BUILD 1ST)'] ?? '1037';

    const statusInner = customStatus['Inner Layer (Hot Press 1st)'] ?? lot.lotStatus ?? 'Valid';
    const statusOuter = customStatus['Outer Layer (Inner Layer Imaging)'] ?? lot.lotStatus ?? 'Valid';
    const statusSto1 = customStatus['STO1 (BUILD 1ST)'] ?? lot.lotStatus ?? 'Valid';

    // Baseline (Dự kiến) - Luôn dùng lot.pnl gốc
    const baselineAmtDay2 = typeInner === '1037' ? (Number(lot.qty1037) || 0) : (Number(lot.pnl) * 2);
    const baselineAmtDay5 = Number(lot.pnl) * 2;
    const baselineAmtDay7 = (Number(lot.sto) >= 1) ? Number(lot.pnl) * 2 : 0;

    if (typeInner === '1037') total1037 += baselineAmtDay2; else total1010 += baselineAmtDay2;
    if (typeOuter === '1037') total1037 += baselineAmtDay5; else total1010 += baselineAmtDay5;
    if (Number(lot.sto) >= 1) {
      if (typeSto1 === '1037') total1037 += baselineAmtDay7; else total1010 += baselineAmtDay7;
    }

    // Actual/Custom (Dùng cho lịch trình và tính Tổng thực tế)
    let amtDay2 = typeInner === '1037' ? (Number(lot.qty1037) || 0) : (Number(pnlInner) * 2);
    let amtDay5 = Number(pnlOuter) * 2;
    let amtDay7 = (Number(lot.sto) >= 1) ? Number(pnlSto1) * 2 : 0;

    // Handle HOLD status
    if (statusInner === 'Hold') amtDay2 = 0;
    if (statusOuter === 'Hold') amtDay5 = 0;
    if (statusSto1 === 'Hold') amtDay7 = 0;

    scheduleArray.push({ date: d2, qty1037: typeInner === '1037' ? amtDay2 : 0, qty1010: typeInner === '1010' ? amtDay2 : 0, pnl: pnlInner, stage: 'Inner Layer (Hot Press 1st)', type: typeInner, fieldKey: 'start1037', isCustom: !!lot.start1037, status: statusInner });
    scheduleArray.push({ date: d5, qty1037: typeOuter === '1037' ? amtDay5 : 0, qty1010: typeOuter === '1010' ? amtDay5 : 0, pnl: pnlOuter, stage: 'Outer Layer (Inner Layer Imaging)', type: typeOuter, fieldKey: 'outer1037', isCustom: !!lot.outer1037, status: statusOuter });
    
    if (Number(lot.sto) >= 1) {
      scheduleArray.push({ date: d7, qty1037: typeSto1 === '1037' ? amtDay7 : 0, qty1010: typeSto1 === '1010' ? amtDay7 : 0, pnl: pnlSto1, stage: 'STO1 (BUILD 1ST)', type: typeSto1, fieldKey: 'end1037', isCustom: !!lot.end1037, status: statusSto1 });
    }
  }

  // Logic 1010
  const totalSto = Number(lot.sto) || 0;
  if (totalSto >= 2 && lot.pnl > 0) {
    let d1010 = parseDateToJS(start1010Str);
    start1010Str = formatDateToVN(d1010);

    const num1010Stages = totalSto - 1;
    
    let currentDate = new Date(d1010);
    let lastDay = null;

    for (let i = 0; i < num1010Stages; i++) {
      const stageNum = i + 2;
      const stageName = `STO${stageNum} (BUILD ${getBuildName(stageNum)})`;
      const fieldKey = i === 0 ? 'start1010' : `custom_${stageName}`;
      let isCustom = false;

      if (i > 0 && customDates[stageName]) {
        currentDate = parseDateToJS(customDates[stageName]);
        isCustom = true;
      }

      const pnlStage = customPnl[stageName] ?? lot.pnl;
      const typeStage = customPpgTypes[stageName] ?? '1010';
      const statusStage = customStatus[stageName] ?? lot.lotStatus ?? 'Valid';
      
      // Baseline (Dự kiến) - Luôn dùng lot.pnl gốc
      const baselineStepAmt = Number(lot.pnl) * 2;
      if (typeStage === '1037') total1037 += baselineStepAmt; else total1010 += baselineStepAmt;

      // Actual/Custom
      let stepAmt = Number(pnlStage) * 2;
      if (statusStage === 'Hold') stepAmt = 0;

      scheduleArray.push({ date: new Date(currentDate), qty1037: typeStage === '1037' ? stepAmt : 0, qty1010: typeStage === '1010' ? stepAmt : 0, pnl: pnlStage, stage: stageName, type: typeStage, fieldKey, isCustom: i === 0 ? !!lot.start1010 : isCustom, status: statusStage });
      
      lastDay = new Date(currentDate);

      if (i < num1010Stages - 1) {
        currentDate = addWorkingDays(currentDate, 2, holidays);
      }
    }
    if (lastDay) end1010Str = formatDateToVN(lastDay); 
  }

  scheduleArray.sort((a, b) => a.date.getTime() - b.date.getTime());

  return { start1037: start1037Str, end1037: end1037Str, start1010: start1010Str, end1010: end1010Str, scheduleArray, calculatedTotal1037: total1037, calculatedTotal1010: total1010 };
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

function AppContent() {
  const [language, setLanguage] = useState<Language>('vi');
  const t = translations[language];

  const [lots, setLots] = useState<Lot[]>(initialLots);
  const [inventory, setInventory] = useState<any[]>(initialInventory);
  const [holidays, setHolidays] = useState<any[]>(initialHolidays);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isAddLotModalOpen, setIsAddLotModalOpen] = useState(false);
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [notification, setNotification] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [notification]);
  
  const getStageStatusLabel = (idx: number, schedule: any[]) => {
    const entry = schedule[idx];
    
    if (entry.stage.includes('Inner Layer') || entry.stage.includes('Outer Layer')) {
      return t.statusOngoing;
    }
    
    if (entry.stage.includes('STO')) {
      const isLastSTO = idx === schedule.length - 1;
      if (isLastSTO) return t.statusTopBot;
      return t.statusBuilding;
    }
    
    return '';
  };

  const getActiveStage = (lot: any) => {
    const schedule = lot.scheduleArray;
    const now = new Date(today);
    now.setHours(0, 0, 0, 0);
    for (let i = 0; i < schedule.length; i++) {
      const entry = schedule[i];
      const isDone = entry.date.getTime() <= now.getTime() && entry.status !== 'Hold';
      if (!isDone) {
        return { entry, index: i };
      }
    }
    return null;
  };
  
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState("");
  
  const [isScanning, setIsScanning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [isUserManagementModalOpen, setIsUserManagementModalOpen] = useState(false);
  const [visibleUserPasswords, setVisibleUserPasswords] = useState<Set<string>>(new Set());
  const [editingPasswordUserId, setEditingPasswordUserId] = useState<string | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  
  const [isSelfChangePasswordModalOpen, setIsSelfChangePasswordModalOpen] = useState(false);
  const [selfPasswordForm, setSelfPasswordForm] = useState({ current: '', new: '', confirm: '' });

  useEffect(() => {
    if (!isUserManagementModalOpen) {
      setVisibleUserPasswords(new Set());
    }
  }, [isUserManagementModalOpen]);

  const isLoggedIn = useMemo(() => {
    return !!currentUser || (firebaseUser?.email === 'tquan7064@gmail.com' && firebaseUser?.emailVerified);
  }, [currentUser, firebaseUser]);

  const isSuperAdmin = useMemo(() => {
    return (firebaseUser?.email === 'tquan7064@gmail.com' && firebaseUser?.emailVerified);
  }, [firebaseUser]);

  const isAdmin = useMemo(() => {
    return (currentUser?.role === 'admin') || isSuperAdmin;
  }, [currentUser, isSuperAdmin]);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });

  useEffect(() => {
    if (!isLoginModalOpen) {
      setShowPassword(false);
      setLoginForm({ username: '', password: '' });
    }
  }, [isLoginModalOpen]);

  const ADMIN_USER = "adminquanth";
  const ADMIN_PASS = "adminquanth";

  // --- FIREBASE AUTH ---
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const handleGoogleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error("Error signing in with Google", error);
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Error signing out", error);
    }
  };

  // --- FIREBASE DATA SYNC ---
  useEffect(() => {
    if (!isAuthReady) return;

    const qLots = query(collection(db, 'lots'), orderBy('id', 'asc'));
    const unsubLots = onSnapshot(qLots, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ ...doc.data() } as Lot));
      if (data.length === 0 && isLoggedIn) {
        // Seed initial data if empty and user is logged in (with password)
        initialLots.forEach(lot => {
          setDoc(doc(db, 'lots', String(lot.id)), lot).catch(e => {
            handleFirestoreError(e, OperationType.WRITE, 'lots');
          });
        });
      } else if (data.length > 0) {
        setLots(data);
      }
    }, (error) => handleFirestoreError(error, OperationType.GET, 'lots'));

    const qInv = query(collection(db, 'inventory'), orderBy('id', 'asc'));
    const unsubInv = onSnapshot(qInv, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ ...doc.data() } as InventoryItem));
      if (data.length === 0 && isLoggedIn) {
        initialInventory.forEach(inv => {
          setDoc(doc(db, 'inventory', inv.id), inv).catch(e => {
            handleFirestoreError(e, OperationType.WRITE, 'inventory');
          });
        });
      } else if (data.length > 0) {
        setInventory(data);
      }
    }, (error) => handleFirestoreError(error, OperationType.GET, 'inventory'));

    const qUsers = query(collection(db, 'users'), orderBy('username', 'asc'));
    const unsubUsers = onSnapshot(qUsers, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ ...doc.data() } as UserAccount));
      setUsers(data);
    }, (error) => handleFirestoreError(error, OperationType.GET, 'users'));

    const qHolidays = query(collection(db, 'holidays'), orderBy('id', 'asc'));
    const unsubHolidays = onSnapshot(qHolidays, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ ...doc.data() }));
      if (data.length === 0 && isLoggedIn) {
        initialHolidays.forEach(h => {
          setDoc(doc(db, 'holidays', String(h.id)), h).catch(e => {
            handleFirestoreError(e, OperationType.WRITE, 'holidays');
          });
        });
      } else if (data.length > 0) {
        setHolidays(data);
      }
    }, (error) => handleFirestoreError(error, OperationType.GET, 'holidays'));

    return () => {
      unsubLots();
      unsubInv();
      unsubUsers();
      unsubHolidays();
    };
  }, [isAuthReady, isLoggedIn]);

  // --- CLEANUP LONG NAMES ---
  useEffect(() => {
    if (!isLoggedIn || inventory.length === 0) return;
    
    inventory.forEach(inv => {
      const newName = shortenMaterialName(inv.name);
      const newMaterial = shortenMaterialName(inv.material || '');
      
      const updates: any = {};
      if (newName !== inv.name) updates.name = newName;
      if (newMaterial !== inv.material) updates.material = newMaterial;
      
      if (Object.keys(updates).length > 0) {
        setDoc(doc(db, 'inventory', inv.id), updates, { merge: true })
          .catch(e => handleFirestoreError(e, OperationType.WRITE, `inventory/${inv.id}`));
      }
    });
  }, [inventory, isLoggedIn]);

  const shortenMaterialName = (name: string) => {
    return name || '';
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    
    // Check Firestore users first
    const foundUser = users.find(u => u.username === loginForm.username && u.password === loginForm.password);
    
    if (foundUser) {
      setCurrentUser(foundUser);
      setIsLoginModalOpen(false);
      setLoginForm({ username: '', password: '' });
      setIsMenuOpen(false);
      return;
    }

    // Fallback to hardcoded admin
    if (loginForm.username === ADMIN_USER && loginForm.password === ADMIN_PASS) {
      setCurrentUser({
        id: 'admin-hardcoded',
        username: ADMIN_USER,
        role: 'admin',
        displayName: 'System Admin'
      });
      setIsLoginModalOpen(false);
      setLoginForm({ username: '', password: '' });
      setIsMenuOpen(false);
    } else {
      alert(t.loginError);
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    handleGoogleSignOut();
    setIsMenuOpen(false);
  };

  const handleCreateUser = async (u: Partial<UserAccount>) => {
    if (!isAdmin) return;
    const id = Date.now().toString();
    const newUser = { ...u, id, createdAt: new Date().toISOString() };
    await setDoc(doc(db, 'users', id), newUser)
      .catch(e => handleFirestoreError(e, OperationType.CREATE, `users/${id}`));
  };

  const handleDeleteUser = async (id: string) => {
    if (!isAdmin) return;
    if (id === 'admin-hardcoded') return;
    await deleteDoc(doc(db, 'users', id))
      .catch(e => handleFirestoreError(e, OperationType.DELETE, `users/${id}`));
  };

  const handleUpdateUser = async (id: string, updates: Partial<UserAccount>) => {
    if (!isAdmin) return;
    if (id === 'admin-hardcoded') return;
    await updateDoc(doc(db, 'users', id), updates)
      .catch(e => handleFirestoreError(e, OperationType.UPDATE, `users/${id}`));
  };

  const handleSelfChangePassword = async () => {
    if (!currentUser || currentUser.id === 'admin-hardcoded') {
      alert('Tài khoản hệ thống không thể đổi mật khẩu qua giao diện này.');
      return;
    }
    
    if (selfPasswordForm.current !== currentUser.password) {
      alert('Mật khẩu hiện tại không đúng.');
      return;
    }
    
    if (selfPasswordForm.new !== selfPasswordForm.confirm) {
      alert('Mật khẩu mới không khớp.');
      return;
    }
    
    if (selfPasswordForm.new.length < 4) {
      alert('Mật khẩu mới phải có ít nhất 4 ký tự.');
      return;
    }

    await updateDoc(doc(db, 'users', currentUser.id), { password: selfPasswordForm.new })
      .then(() => {
        alert('Đổi mật khẩu thành công!');
        setIsSelfChangePasswordModalOpen(false);
        setSelfPasswordForm({ current: '', new: '', confirm: '' });
      })
      .catch(e => handleFirestoreError(e, OperationType.UPDATE, `users/${currentUser.id}`));
  };

  const [newLot, setNewLot] = useState<any>({
    lotNumber: '', model: '', input: '', output: '', pnl: 0, ivh: 0, sto: 0, qty1037: '', qty1010: '', actual1037: 0, actual1010: 0, outer1037: '', lotStatus: 'Valid'
  });
  
  const [newHoliday, setNewHoliday] = useState<any>({ type: 'OFF', start: '', end: '', desc: '' });
  
  const [showExpired, setShowExpired] = useState(false);

  const [currentMonthDate, setCurrentMonthDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });

  const [today, setToday] = useState(new Date());

  // Tự động cập nhật ngày hiện tại theo thời gian thực
  React.useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      if (now.toDateString() !== today.toDateString()) {
        setToday(now);
        // Nếu sang ngày mới mà là tháng mới, tự động chuyển lịch
        if (now.getMonth() !== today.getMonth()) {
          const newMonth = new Date(now.getFullYear(), now.getMonth(), 1);
          setCurrentMonthDate(newMonth);
        }
      }
    }, 60000); // Kiểm tra mỗi phút
    return () => clearInterval(timer);
  }, [today]);

  const processedLots = useMemo(() => {
    // 1. Tính toán tồn kho vật lý tổng thể (Đầu kỳ + Nhập - Xuất thủ công) cho các lô chưa hết hạn
    const physicalStock = inventory.reduce((acc, inv) => {
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      const expiry = getExpiryInfo(inv.entryDate, inv.construction || inv.id);
      if (expiry.status !== 'EXPIRED') {
        const available = (Number(inv.openingStock) || 0) + (Number(inv.received) || 0);
        const manualIssued = Number(inv.manualIssued) || 0;
        acc[type] = (acc[type] || 0) + (available - manualIssued);
      }
      return acc;
    }, { '1037': 0, '1010': 0 } as Record<string, number>);

    // 2. Thu thập TẤT CẢ các công đoạn từ TẤT CẢ các lot để xử lý theo trình tự thời gian
    const allStages: any[] = [];
    lots.forEach(lot => {
      const { scheduleArray } = calculateLotSchedule(lot, holidays);
      scheduleArray.forEach(s => {
        allStages.push({ 
          ...s, 
          lotId: lot.id,
          originalLot: lot 
        });
      });
    });

    // Sắp xếp toàn bộ công đoạn theo ngày (trình tự thời gian thực tế trên line)
    allStages.sort((a, b) => {
      const timeA = a.date.getTime();
      const timeB = b.date.getTime();
      if (timeA !== timeB) return timeA - timeB;
      // Nếu cùng ngày, ưu tiên lot có ngày input sớm hơn (FIFO kế hoạch)
      const inputA = parseDateToJS(a.originalLot.input).getTime();
      const inputB = parseDateToJS(b.originalLot.input).getTime();
      if (inputA !== inputB) return inputA - inputB;
      return Number(a.lotId) - Number(b.lotId);
    });

    const runningStock = { ...physicalStock };
    const stuckLots = new Set<number>();
    const stageResults: Record<string, { status: 'Hold' | 'Valid' | 'Expired', qty1037: number, qty1010: number }> = {};

    // 3. Duyệt trình tự thời gian để trừ tồn kho và quyết định HOLD
    allStages.forEach(stage => {
      const lotId = stage.lotId;
      const type = stage.type;
      const qty = (stage.qty1037 || 0) + (stage.qty1010 || 0);
      const key = `${lotId}-${stage.stage}`;
      const isPastOrToday = stage.date.getTime() <= today.getTime();

      // Nếu lot này đã bị kẹt ở công đoạn trước đó, các công đoạn sau tự động HOLD
      if (stuckLots.has(lotId)) {
        stageResults[key] = { status: 'Hold', qty1037: 0, qty1010: 0 };
        return;
      }

      // Trạng thái hiện tại (ưu tiên custom của người dùng)
      const userStatus = stage.originalLot.customStatus?.[stage.stage] || stage.originalLot.lotStatus || 'Valid';
      
      if (userStatus === 'Hold' || userStatus === 'Expired') {
        stageResults[key] = { status: userStatus, qty1037: 0, qty1010: 0 };
        if (userStatus === 'Hold') stuckLots.add(lotId);
        return;
      }

      // Nếu là công đoạn đã qua hoặc đang diễn ra (Done), không được phép HOLD tự động do thiếu hàng
      // Vì thực tế hàng đã được xuất kho và sử dụng rồi
      if (isPastOrToday) {
        stageResults[key] = { 
          status: 'Valid', 
          qty1037: stage.qty1037, 
          qty1010: stage.qty1010 
        };
        return;
      }

      // Kiểm tra tồn kho cho các công đoạn TƯƠNG LAI
      if (runningStock[type] >= qty) {
        // Đủ hàng -> Cho phép sản xuất và trừ tồn kho
        runningStock[type] -= qty;
        stageResults[key] = { 
          status: 'Valid', 
          qty1037: stage.qty1037, 
          qty1010: stage.qty1010 
        };
      } else {
        // Thiếu hàng -> HOLD công đoạn này và đánh dấu lot này bị kẹt
        stageResults[key] = { status: 'Hold', qty1037: 0, qty1010: 0 };
        stuckLots.add(lotId);
      }
    });

    // 4. Tái cấu trúc lại dữ liệu lots với kết quả đã tính toán
    return lots.map(lot => {
      const { start1037, end1037, start1010, end1010, scheduleArray: rawSchedule, calculatedTotal1037, calculatedTotal1010 } = calculateLotSchedule(lot, holidays);
      
      const autoStatus: Record<string, 'Hold' | 'Valid' | 'Expired'> = {};
      const finalSchedule = rawSchedule.map(s => {
        const result = stageResults[`${lot.id}-${s.stage}`];
        autoStatus[s.stage] = result.status;
        return {
          ...s,
          qty1037: result.qty1037,
          qty1010: result.qty1010,
          status: result.status
        };
      });

      let autoActual1037 = 0;
      let autoActual1010 = 0;
      
      finalSchedule.forEach(entry => {
        // Hiển thị tổng các PPG đã sử dụng cho lot đó (tất cả các công đoạn Valid)
        autoActual1037 += (entry.qty1037 || 0);
        autoActual1010 += (entry.qty1010 || 0);
      });

      return { 
        ...lot, 
        start1037, 
        end1037, 
        start1010, 
        end1010, 
        scheduleArray: finalSchedule, 
        calculatedTotal1037, 
        calculatedTotal1010,
        autoActual1037,
        autoActual1010,
        autoStatus
      };
    });
  }, [lots, inventory, holidays, today]);

  const selectedLotDetails = useMemo(() => {
    return processedLots.find(l => l.id === selectedLotId);
  }, [processedLots, selectedLotId]);

  const masterTimeline = useMemo(() => {
    const timeline: any = {}; 
    processedLots.forEach(lot => {
      lot.scheduleArray.forEach(entry => {
        const dateStr = getLocalYMD(entry.date);
        if (!timeline[dateStr]) timeline[dateStr] = { 1037: 0, 1010: 0 };
        timeline[dateStr][1037] += entry.qty1037;
        timeline[dateStr][1010] += entry.qty1010;
      });
    });
    return timeline;
  }, [processedLots]);

  const totalActualConsumption = useMemo(() => {
    let total1037 = 0;
    let total1010 = 0;
    processedLots.forEach(lot => {
      total1037 += (lot.autoActual1037 || 0);
      total1010 += (lot.autoActual1010 || 0);
    });
    return { 1037: total1037, 1010: total1010 };
  }, [processedLots]);

  const inventoryWithAutoValues = useMemo(() => {
    // Sắp xếp theo ngày nhập kho để áp dụng FIFO
    const sortedInv = [...inventory].sort((a, b) => {
      const dateA = parseDateToJS(a.entryDate).getTime();
      const dateB = parseDateToJS(b.entryDate).getTime();
      return dateA - dateB;
    });

    const totalManualIssuedNonExpired = sortedInv.reduce((acc, inv) => {
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      const expiry = getExpiryInfo(inv.entryDate, inv.construction || inv.id);
      if (expiry.status !== 'EXPIRED') {
        acc[type] = (acc[type] || 0) + (Number(inv.manualIssued) || 0);
      }
      return acc;
    }, {} as Record<string, number>);

    let remaining1037 = totalActualConsumption[1037];
    let remaining1010 = totalActualConsumption[1010];

    return sortedInv.map(inv => {
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      const available = (Number(inv.openingStock) || 0) + (Number(inv.received) || 0);
      const expiry = getExpiryInfo(inv.entryDate, inv.construction || inv.id);
      const isExpired = expiry.status === 'EXPIRED';
      
      let autoIssued = 0;
      // Tính toán lượng tiêu hao tự động dựa trên tồn kho sẵn có (trước khi trừ manualIssued)
      if (!isExpired) {
        if (type === '1037') {
          autoIssued = Math.min(available, remaining1037);
        } else {
          autoIssued = Math.min(available, remaining1010);
        }
      }

      const manualAdjustment = Number(inv.manualIssued) || 0;
      let totalIssued = autoIssued + manualAdjustment;
      
      // Đảm bảo tổng xuất không vượt quá lượng sẵn có và không âm
      totalIssued = Math.max(0, Math.min(available, totalIssued));

      // Cập nhật lượng demand còn lại cho các batch sau dựa trên lượng THỰC TẾ đã xuất (ưu tiên cho SX)
      const consumedForWIP = Math.min(totalIssued, type === '1037' ? remaining1037 : remaining1010);
      if (type === '1037') {
        remaining1037 -= consumedForWIP;
      } else {
        remaining1010 -= consumedForWIP;
      }

      const stock = Math.max(0, available - totalIssued);
      const effectiveStock = isExpired ? 0 : stock;

      return { 
        ...inv, 
        issued: totalIssued, 
        autoIssued,
        stock, 
        effectiveStock, 
        expiryStatus: expiry.status, 
        expiryDate: expiry.expiryDate 
      };
    });
  }, [inventory, totalActualConsumption]);

  const dashboardData = useMemo(() => {
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    // Sử dụng dữ liệu đã tính toán tự động
    const totalEffectiveStockByType = inventoryWithAutoValues.reduce((acc, inv) => {
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      acc[type] = (acc[type] || 0) + inv.effectiveStock;
      return acc;
    }, {} as Record<string, number>);

    const totalOnOrderByType = inventoryWithAutoValues.reduce((acc, inv) => {
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      acc[type] = (acc[type] || 0) + (Number(inv.onOrder) || 0);
      return acc;
    }, {} as Record<string, number>);

    // Find latest entry date for each type
    const latestEntryDateByType = inventoryWithAutoValues.reduce((acc, inv) => {
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      const entryDate = parseDateToJS(inv.entryDate);
      if (!acc[type] || entryDate > acc[type]) {
        acc[type] = entryDate;
      }
      return acc;
    }, {} as Record<string, Date>);

    return inventoryWithAutoValues.map(inv => {
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      const typeKey = type as '1037' | '1010';
      
      const totalStock = totalEffectiveStockByType[type] || 0;
      const totalOnOrder = totalOnOrderByType[type] || 0;
      const leadTime = Number(inv.leadTime) || 0;
      const safeStock = Number(inv.safeStock) || 0;
      
      let simulatedStock = totalStock + totalOnOrder;
      let demandInLeadTime = 0;
      let daysRemaining = 999;
      let exhaustionDateStr = '-';

      // Hard override for low stock as requested by user
      if (totalStock < 20) {
        daysRemaining = 0;
        exhaustionDateStr = formatDateToVN(startOfToday);
      }

      // Reset simulated stock for calculation
      let currentSimStock = totalStock + totalOnOrder;

      for (let i = 0; i < 365; i++) {
        const simDate = addDays(startOfToday, i);
        const dateStr = getLocalYMD(simDate);
        const dailyNeed = masterTimeline[dateStr]?.[typeKey] || 0;

        if (i < leadTime) demandInLeadTime += dailyNeed;
        
        currentSimStock -= dailyNeed;

        if (currentSimStock <= 0 && daysRemaining === 999) {
          daysRemaining = i;
          exhaustionDateStr = formatDateToVN(simDate);
        }
      }

      // Special case for 1037
      if (type === '1037') {
        const latestEntry = latestEntryDateByType['1037'];
        if (latestEntry) {
          const sixMonthsLater = new Date(latestEntry);
          sixMonthsLater.setMonth(sixMonthsLater.getMonth() + 6);
          
          // Calculate days from today to 6 months later
          const diffTime = sixMonthsLater.getTime() - startOfToday.getTime();
          const shelfLifeDays = Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
          
          // If consumption is slower than shelf life, or > 365 days
          if (daysRemaining > shelfLifeDays || daysRemaining === 999) {
            daysRemaining = shelfLifeDays;
            exhaustionDateStr = formatDateToVN(sixMonthsLater);
          }
        }
      }

      const isDanger = (totalStock + totalOnOrder - demandInLeadTime) < safeStock;
      return { 
        ...inv, 
        demandInLeadTime, 
        daysRemaining, 
        exhaustionDateStr, 
        isDanger,
        // Ensure grouped stock matches effective stock
        groupStock: totalStock
      };
    });
  }, [masterTimeline, inventory, today]);

  const groupedDashboardData = useMemo(() => {
    const groups: Record<string, any> = {};
    dashboardData.forEach(inv => {
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      if (!groups[type]) {
        groups[type] = {
          id: type,
          name: shortenMaterialName(inv.name),
          stock: 0,
          expiredStock: 0,
          safeStock: inv.safeStock,
          onOrder: 0,
          orderDate: inv.orderDate || '',
          leadTime: inv.leadTime,
          demandInLeadTime: inv.demandInLeadTime,
          daysRemaining: inv.daysRemaining,
          exhaustionDateStr: inv.exhaustionDateStr,
          isDanger: inv.isDanger
        };
      }
      
      const currentStock = Number(inv.stock) || 0;
      if (inv.expiryStatus === 'EXPIRED') {
        groups[type].expiredStock += currentStock;
      } else {
        groups[type].stock += currentStock;
      }
      
      groups[type].onOrder += Number(inv.onOrder) || 0;
      // Keep max lead time and safe stock for the group
      groups[type].leadTime = Math.max(groups[type].leadTime, inv.leadTime);
      groups[type].safeStock = Math.max(groups[type].safeStock, inv.safeStock);
    });
    return Object.values(groups);
  }, [dashboardData]);

  const handleAddBatch = (type: '1037' | '1010') => {
    const newId = `${type}-${Date.now()}`;
    const template = inventory.find(i => i.construction === type) || inventory[0];
    const newBatch = {
      ...template,
      id: newId,
      openingStock: 0,
      received: 0,
      issued: 0,
      manualIssued: 0,
      stock: 0,
      onOrder: 0,
      orderDate: '',
      entryDate: formatDateToVN(new Date())
    };
    setDoc(doc(db, 'inventory', newId), newBatch)
      .catch(e => handleFirestoreError(e, OperationType.CREATE, `inventory/${newId}`));
  };

  const handleGroupInfoChange = (type: string, field: string, value: any) => {
    inventory.filter(i => (i.construction || (i.id.includes('1037') ? '1037' : '1010')) === type).forEach(batch => {
      handleInventoryChange(batch.id, field, value);
    });
  };

  const ppgTableGroups = useMemo(() => {
    const groups: Record<string, any[]> = {};
    inventoryWithAutoValues.forEach(inv => {
      // Only include non-expired items in the main table unless showExpired is true
      if (!showExpired && inv.expiryStatus === 'EXPIRED') return;
      
      const type = inv.construction || (inv.id.includes('1037') ? '1037' : '1010');
      if (!groups[type]) groups[type] = [];
      groups[type].push(inv);
    });
    // Sort groups to ensure 1037 comes before 1010 or vice versa consistently
    return Object.entries(groups).sort(([a], [b]) => b.localeCompare(a));
  }, [inventoryWithAutoValues, showExpired]);

  const calendarDays = useMemo(() => {
    const year = currentMonthDate.getFullYear();
    const month = currentMonthDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    const days: any[] = [];
    let startPadding = firstDay.getDay() - 1;
    if (startPadding < 0) startPadding = 6; 

    const prevMonthLastDay = new Date(year, month, 0).getDate();
    for (let i = startPadding - 1; i >= 0; i--) {
      days.push({ date: new Date(year, month - 1, prevMonthLastDay - i), isCurrentMonth: false });
    }

    for (let i = 1; i <= lastDay.getDate(); i++) {
      days.push({ date: new Date(year, month, i), isCurrentMonth: true });
    }

    const remainingCells = 42 - days.length;
    for (let i = 1; i <= remainingCells; i++) {
      days.push({ date: new Date(year, month + 1, i), isCurrentMonth: false });
    }

    return days;
  }, [currentMonthDate]);

  const orderEventsMap = useMemo(() => {
    const map: any = {};
    inventory.forEach(inv => {
      if (inv.orderDate && Number(inv.onOrder) > 0) {
        const orderDateStr = inv.orderDate;
        const orderDateJS = new Date(orderDateStr);
        if (isNaN(orderDateJS.getTime())) return;

        const arrivalDateJS = new Date(orderDateJS);
        arrivalDateJS.setDate(arrivalDateJS.getDate() + Number(inv.leadTime));
        const arrivalDateStr = getLocalYMD(arrivalDateJS);

        if (!map[orderDateStr]) map[orderDateStr] = [];
        map[orderDateStr].push({ type: 'ORDER', name: inv.id, qty: inv.onOrder });

        if (!map[arrivalDateStr]) map[arrivalDateStr] = [];
        map[arrivalDateStr].push({ type: 'ARRIVAL', name: inv.id, qty: inv.onOrder });
      }
    });
    return map;
  }, [inventory]);

  const handlePrevMonth = () => setCurrentMonthDate(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  const handleNextMonth = () => setCurrentMonthDate(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));

  const handleInventoryChange = (id: string, field: string, value: any) => {
    const inv = inventory.find(i => i.id === id);
    if (!inv) return;
    
    let newValue = value;
    const numericFields = ['onOrder', 'leadTime', 'stock', 'safeStock', 'openingStock', 'received', 'issued', 'manualIssued'];
    if (numericFields.includes(field)) {
      newValue = value === '' ? 0 : Number(value);
    } else if (field === 'name' || field === 'material') {
      newValue = shortenMaterialName(String(value));
    }
    
    const updates: any = { [field]: newValue };
    
    setDoc(doc(db, 'inventory', id), updates, { merge: true })
      .catch(e => handleFirestoreError(e, OperationType.WRITE, `inventory/${id}`));
  };

  const handleConfirmArrival = (constructionId: string, amount: number) => {
    if (!isLoggedIn || amount <= 0) return;
    
    const type = constructionId;
    const batches = inventory.filter(i => (i.construction || (i.id.includes('1037') ? '1037' : '1010')) === type);
    
    // Find template from existing batches or global inventory
    const template = batches[0] || inventory.find(i => i.id.includes(type)) || inventory[0];
    const newId = `${type}-${Date.now()}`;
    
    const newBatch = {
      ...template,
      id: newId,
      openingStock: 0,
      received: amount,
      issued: 0,
      stock: amount,
      entryDate: formatDateToVN(new Date()),
      onOrder: 0,
      orderDate: ''
    };

    setDoc(doc(db, 'inventory', newId), newBatch)
      .then(() => {
        // Reset onOrder for all batches of this type
        batches.forEach(batch => {
          setDoc(doc(db, 'inventory', batch.id), { 
            onOrder: 0,
            orderDate: ''
          }, { merge: true })
          .catch(e => handleFirestoreError(e, OperationType.WRITE, `inventory/${batch.id}`));
        });
      })
      .catch(e => handleFirestoreError(e, OperationType.CREATE, `inventory/${newId}`));
  };

  const handleLotDateChange = (id: number, field: string, value: string) => {
    const lot = lots.find(l => l.id === id);
    if (!lot) return;

    if (!value) {
      const newLot: any = { ...lot };
      delete newLot[field];
      setDoc(doc(db, 'lots', String(id)), newLot)
        .catch(e => handleFirestoreError(e, OperationType.WRITE, `lots/${id}`));
      return;
    }
    const [y, m, d] = value.split('-');
    const formattedDate = `${d}/${m}/${y}`;
    setDoc(doc(db, 'lots', String(id)), { [field]: formattedDate }, { merge: true })
      .catch(e => handleFirestoreError(e, OperationType.WRITE, `lots/${id}`));
  };

  const handleDeleteLot = (id: number) => {
    deleteDoc(doc(db, 'lots', String(id)))
      .catch(e => handleFirestoreError(e, OperationType.DELETE, `lots/${id}`));
  };

  const handleStageDateChange = (lotId: number, fieldKey: string, stageName: string, newValueStr: string) => {
    const lot = lots.find(l => l.id === lotId);
    if (!lot) return;

    if (!newValueStr) {
      if (['start1037', 'outer1037', 'end1037', 'start1010'].includes(fieldKey)) {
        const newLot: any = { ...lot };
        delete newLot[fieldKey];
        setDoc(doc(db, 'lots', String(lotId)), newLot)
          .catch(e => handleFirestoreError(e, OperationType.UPDATE, `lots/${lotId}`));
      } else {
        const newLot: any = { ...lot };
        if (newLot.customDates) {
          const newCustomDates = { ...newLot.customDates };
          delete newCustomDates[stageName];
          newLot.customDates = newCustomDates;
        }
        setDoc(doc(db, 'lots', String(lotId)), newLot)
          .catch(e => handleFirestoreError(e, OperationType.UPDATE, `lots/${lotId}`));
      }
      return;
    }

    const [y, m, d] = newValueStr.split('-');
    const newDate = new Date(Number(y), Number(m) - 1, Number(d));
    
    const schedule = calculateLotSchedule(lot, holidays).scheduleArray;
    const stageIndex = schedule.findIndex(s => s.stage === stageName);
    if (stageIndex === -1) return;
    
    const oldDate = schedule[stageIndex].date;
    const deltaMs = newDate.getTime() - oldDate.getTime();
    
    if (deltaMs === 0) return;

    const updates: any = {};
    
    // Shift current and subsequent stages
    for (let i = stageIndex; i < schedule.length; i++) {
      const s = schedule[i];
      const currentOldDate = s.date;
      const currentNewDate = new Date(currentOldDate.getTime() + deltaMs);
      const formattedNewDate = formatDateToVN(currentNewDate);
      
      if (['start1037', 'outer1037', 'end1037', 'start1010'].includes(s.fieldKey)) {
        updates[s.fieldKey] = formattedNewDate;
      } else {
        updates[`customDates.${s.stage}`] = formattedNewDate;
      }
    }

    setDoc(doc(db, 'lots', String(lotId)), updates, { merge: true })
      .then(() => {
        if (updates.customStatus) {
          // If we just updated status, we might want a notification, but usually it's handled in toggle
        }
      })
      .catch(e => handleFirestoreError(e, OperationType.WRITE, `lots/${lotId}`));
  };

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setNotification({ message, type });
  };

  const handleToggleStageStatus = (lotId: number, stageName: string, fieldKey: string, isDone: boolean, desiredStatus: string) => {
    const lot = lots.find(l => l.id === lotId);
    if (!lot) return;

    if (isDone) {
      setConfirmDialog({
        isOpen: true,
        title: "Xác nhận",
        message: "Bạn muốn chuyển công đoạn này về trạng thái chưa hoàn thành?",
        onConfirm: () => {
          const tomorrow = new Date(today);
          tomorrow.setDate(tomorrow.getDate() + 1);
          handleStageDateChange(lotId, fieldKey, stageName, getLocalYMD(tomorrow));
          showNotification(`Đã chuyển công đoạn "${stageName}" về trạng thái chưa hoàn thành.`);
          setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        }
      });
    } else if (desiredStatus === t.statusOngoing || desiredStatus === t.statusBuilding || desiredStatus === t.statusTopBot) {
      setConfirmDialog({
        isOpen: true,
        title: "Xác nhận hoàn thành",
        message: `Công đoạn "${stageName}" đã hoàn thành?`,
        onConfirm: () => {
          handleStageDateChange(lotId, fieldKey, stageName, getLocalYMD(today));
          showNotification(`Công đoạn "${stageName}" đã hoàn thành.`);
          setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        }
      });
    }
  };

  const handleLotChange = (id: number, field: string, value: any) => {
    const lot = lots.find(l => l.id === id);
    if (!lot) return;

    const isNumericField = ['pnl', 'ivh', 'sto', 'qty1037', 'qty1010', 'actual1037', 'actual1010'].includes(field);
    const newValue = isNumericField ? (value === '' ? '' : Number(value)) : value;
    
    setDoc(doc(db, 'lots', String(id)), { [field]: newValue }, { merge: true })
      .catch(e => handleFirestoreError(e, OperationType.WRITE, `lots/${id}`));
  };

  const handleStagePnlChange = (lotId: number, stageName: string, newPnlStr: string) => {
    const lot = lots.find(l => l.id === lotId);
    if (!lot) return;

    const newPnl = Number(newPnlStr) || 0;
    const schedule = calculateLotSchedule(lot, holidays).scheduleArray;
    const stageIndex = schedule.findIndex(s => s.stage === stageName);
    if (stageIndex === -1) return;

    const updatedCustomPnl = { ...(lot.customPnl || {}) };
    for (let i = stageIndex; i < schedule.length; i++) {
      updatedCustomPnl[schedule[i].stage] = newPnl;
    }

    setDoc(doc(db, 'lots', String(lotId)), { customPnl: updatedCustomPnl }, { merge: true })
      .catch(e => handleFirestoreError(e, OperationType.WRITE, `lots/${lotId}`));
  };

  const handleStageStatusChange = (lotId: number, stageName: string, status: 'Hold' | 'Valid' | 'Expired') => {
    const lot = lots.find(l => l.id === lotId);
    if (!lot) return;

    const schedule = calculateLotSchedule(lot, holidays).scheduleArray;
    const stageIndex = schedule.findIndex(s => s.stage === stageName);
    if (stageIndex === -1) return;

    const oldStatus = lot.customStatus?.[stageName] || lot.lotStatus || 'Valid';
    const customStatus = { ...(lot.customStatus || {}) };
    const customDates = { ...(lot.customDates || {}) };
    let start1037 = lot.start1037;
    let start1010 = lot.start1010;
    let outer1037 = lot.outer1037;
    let end1037 = lot.end1037;

    // Cascading status change
    for (let i = stageIndex; i < schedule.length; i++) {
      customStatus[schedule[i].stage] = status;
    }

    // Handle date update when changing FROM Hold
    if (oldStatus === 'Hold' && status !== 'Hold') {
      const todayStr = formatDateToVN(new Date());
      const currentStage = schedule[stageIndex];
      
      if (currentStage.fieldKey === 'start1037') start1037 = todayStr;
      else if (currentStage.fieldKey === 'start1010') start1010 = todayStr;
      else if (currentStage.fieldKey === 'outer1037') outer1037 = todayStr;
      else if (currentStage.fieldKey === 'end1037') end1037 = todayStr;
      else if (currentStage.fieldKey.startsWith('custom_')) {
        customDates[currentStage.stage] = todayStr;
      }

      // If it's an STO stage, subsequent STO stages should also update (they will be recalculated by calculateLotSchedule if we don't have custom dates for them)
      // Actually, we should probably clear subsequent custom dates to let them be recalculated from the new today date
      for (let i = stageIndex + 1; i < schedule.length; i++) {
        if (schedule[i].fieldKey.startsWith('custom_')) {
          delete customDates[schedule[i].stage];
        }
      }
    }

    setDoc(doc(db, 'lots', String(lotId)), { 
      customStatus, 
      customDates, 
      start1037, 
      start1010, 
      outer1037, 
      end1037 
    }, { merge: true })
      .catch(e => handleFirestoreError(e, OperationType.WRITE, `lots/${lotId}`));
  };

  const handleStagePpgTypeChange = (lotId: number, stageName: string, newType: '1010' | '1037') => {
    const lot = lots.find(l => l.id === lotId);
    if (!lot) return;

    const updatedCustomPpgTypes = { ...(lot.customPpgTypes || {}) };
    updatedCustomPpgTypes[stageName] = newType;

    setDoc(doc(db, 'lots', String(lotId)), { customPpgTypes: updatedCustomPpgTypes }, { merge: true })
      .catch(e => handleFirestoreError(e, OperationType.WRITE, `lots/${lotId}`));
  };

  const handleAddLot = (e: React.FormEvent) => {
    e.preventDefault();
    const formatToVN = (dateStr: string) => {
      if (!dateStr) return '';
      const [y, m, d] = dateStr.split('-');
      return `${d}/${m}/${y}`;
    };

    const newId = lots.length > 0 ? Math.max(...lots.map(l => l.id)) + 1 : 1;
    const lotToAdd = {
      ...newLot,
      id: newId,
      input: formatToVN(newLot.input),
      output: formatToVN(newLot.output),
      qty1037: Number(newLot.qty1037) || 0,
      qty1010: Number(newLot.qty1010) || 0,
      actual1037: 0,
      actual1010: 0,
      pnl: Number(newLot.pnl) || 0,
      ivh: Number(newLot.ivh) || 0,
      sto: Number(newLot.sto) || 0,
      lotStatus: newLot.lotStatus || 'Valid'
    };
    
    setDoc(doc(db, 'lots', String(newId)), lotToAdd)
      .then(() => {
        setIsAddLotModalOpen(false);
        setNewLot({ lotNumber: '', model: '', input: '', output: '', pnl: 0, ivh: 0, sto: 0, qty1037: '', qty1010: 0, actual1037: 0, actual1010: 0, outer1037: '', lotStatus: 'Valid' });
      })
      .catch(e => handleFirestoreError(e, OperationType.CREATE, `lots/${newId}`));
  };

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if(!newHoliday.start || !newHoliday.end) return;
    const formatToVN = (dateStr: string) => {
      const [y, m, d] = dateStr.split('-');
      return `${d}/${m}/${y}`;
    };
    const newId = holidays.length > 0 ? Math.max(...holidays.map(h => h.id)) + 1 : 1;
    const hToAdd = {
      id: newId,
      type: newHoliday.type,
      start: formatToVN(newHoliday.start),
      end: formatToVN(newHoliday.end),
      desc: newHoliday.desc || (newHoliday.type === 'WORK' ? 'Tăng ca / Làm bù' : 'Nghỉ lễ')
    };
    
    setDoc(doc(db, 'holidays', String(newId)), hToAdd)
      .then(() => {
        setNewHoliday({ type: 'OFF', start: '', end: '', desc: '' });
      })
      .catch(e => handleFirestoreError(e, OperationType.CREATE, `holidays/${newId}`));
  };
  
  const handleDeleteHoliday = (id: number) => {
    deleteDoc(doc(db, 'holidays', String(id)))
      .catch(e => handleFirestoreError(e, OperationType.DELETE, `holidays/${id}`));
  };

  const exportToCSV = () => {
    let csvContent = "\uFEFFBẢNG QUẢN LÝ TỒN KHO PPG - THEO LỊCH TRÌNH CÔNG ĐOẠN\n\n";
    
    csvContent += "Mã NVL,Tồn kho hiện tại,Tồn an toàn,Đang đặt hàng,Nhu cầu trong Lead Time,Số ngày dùng còn lại,Ngày cạn kiệt,CẢNH BÁO\n";
    dashboardData.forEach(inv => {
      csvContent += `${shortenMaterialName(inv.name)},${inv.stock},${inv.safeStock},${inv.onOrder},${inv.demandInLeadTime},${inv.daysRemaining === 999 ? '> 365' : inv.daysRemaining},${inv.exhaustionDateStr},${inv.isDanger ? 'ĐẶT HÀNG NGAY' : 'AN TOÀN'}\n`;
    });
    
    csvContent += "\n\nBẢNG ĐẶT HÀNG NGUYÊN VẬT LIỆU (PO)\n";
    inventory.forEach(inv => {
      const expectedDate = (inv.orderDate && Number(inv.onOrder) > 0) ? calculateExpectedDate(inv.orderDate, inv.leadTime) : '-';
      csvContent += `${shortenMaterialName(inv.name)},${inv.orderDate},${inv.onOrder},${inv.leadTime},${expectedDate}\n`;
    });

    csvContent += "\n\nBẢNG QUẢN LÝ LỊCH ĐẶC BIỆT (NGHỈ LỄ / LÀM BÙ)\n";
    csvContent += "Loại,Từ ngày,Đến ngày,Lý do\n";
    holidays.forEach(h => csvContent += `${h.type === 'WORK' ? 'Làm bù' : 'Nghỉ lễ'},${h.start},${h.end},${h.desc}\n`);

    csvContent += "\n\nCHI TIẾT CÁC LOT HÀNG ĐANG CHẠY\n";
    csvContent += `STT,Số Lot,Model,Ngày Input,Ngày xuất hàng,PNL,IVH Layer,STO Layer,${t.total1037},${t.total1010},${t.actual1037},${t.actual1010}\n`;
    processedLots.forEach((lot, index) => {
      csvContent += `${index + 1},${lot.lotNumber},${lot.model},${lot.input},${lot.output},${lot.pnl},${lot.ivh},${lot.sto},${lot.qty1037},${lot.qty1010},${lot.actual1037 || 0},${lot.actual1010 || 0}\n`;
    });

    csvContent += "\n\nLỊCH TRÌNH TIÊU HAO CHI TIẾT TỪNG CÔNG ĐOẠN\n";
    csvContent += "Số Lot,Model,Ngày thực hiện,Loại PPG,Tên Công Đoạn,Số lượng tiêu hao\n";
    processedLots.forEach(lot => {
      lot.scheduleArray.forEach((entry: any) => {
        const qty = entry.type === '1037' ? entry.qty1037 : entry.qty1010;
        csvContent += `${lot.lotNumber},${lot.model},${formatDateToVN(entry.date)},PPG ${entry.type},${entry.stage},${qty.toFixed(2)}\n`;
      });
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "QuanLy_TonKho_PPG_PhanTichCongDoan.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const callGeminiAI = async () => {
    setIsAiModalOpen(true);
    setIsAiLoading(true);
    setAiResponse("");

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      setAiResponse("Lỗi: Chưa cấu hình API Key.");
      setIsAiLoading(false);
      return;
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const inventoryContext = dashboardData.map(inv => {
        const expectedArrival = (inv.orderDate && inv.onOrder > 0) ? calculateExpectedDate(inv.orderDate, inv.leadTime) : 'N/A';
        return `${shortenMaterialName(inv.name)}: Stock ${inv.stock}, Safe ${inv.safeStock}. Demand in ${inv.leadTime} days: ${inv.demandInLeadTime}. Exhaustion: ${inv.exhaustionDateStr}. Order: ${inv.onOrder} (ETA: ${expectedArrival}).`;
      }).join('\n');

      const prompt = t.aiPrompt.replace('{context}', inventoryContext);

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ parts: [{ text: prompt }] }],
      });

      setAiResponse(response.text || "Lỗi phản hồi.");
    } catch (error) {
      console.error(error);
      setAiResponse("Lỗi kết nối AI.");
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleScanImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsScanning(true);
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      alert("API Key missing");
      setIsScanning(false);
      return;
    }

    try {
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve) => {
        reader.onload = () => {
          const base64 = (reader.result as string).split(',')[1];
          resolve(base64);
        };
      });
      reader.readAsDataURL(file);
      const base64Data = await base64Promise;

      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [
          {
            parts: [
              { text: t.ocrPrompt },
              { inlineData: { mimeType: file.type, data: base64Data } }
            ]
          }
        ]
      });

      const text = response.text;
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const data = JSON.parse(jsonMatch[0]);
        setNewLot({
          ...newLot,
          lotNumber: data.lotNumber || '',
          model: data.model || '',
          input: data.input || '',
          output: data.output || '',
          pnl: data.pnl || 0,
          qty1037: data.qty1037 || 0,
          qty1010: data.qty1010 || 0,
        });
      }
    } catch (error) {
      console.error("Scan error:", error);
      alert(t.scanError);
    } finally {
      setIsScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4 md:p-6 font-sans pb-20">
      <div className="max-w-[1450px] mx-auto space-y-6">
        
        {/* Top Branding Header */}
        <div className="flex justify-between items-end border-b-2 border-gray-200 pb-2 mb-1 relative">
          <div className="text-3xl font-black tracking-tighter italic">
            <span className="text-red-600">M</span>
            <span className="text-blue-600">E</span>
            <span className="text-red-600">GAELEC - STO Team</span>
          </div>
          <div className="text-[10px] text-black font-bold uppercase tracking-widest pb-1">
            By QuânTH
          </div>
        </div>

        {!isLoggedIn && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-amber-50 border border-amber-200 p-3 rounded-xl flex items-center gap-3 text-amber-800 shadow-sm"
          >
            <AlertCircle size={20} className="shrink-0" />
            <div className="flex-1">
              <p className="text-xs font-bold">Bạn đang ở chế độ Xem (Read-only)</p>
              <p className="text-[10px] opacity-80">Vui lòng đăng nhập bằng mật khẩu Admin để có quyền lưu và thay đổi dữ liệu.</p>
            </div>
            <button 
              onClick={() => setIsLoginModalOpen(true)}
              className="px-3 py-1.5 bg-amber-600 text-white text-[10px] font-bold rounded-lg hover:bg-amber-700 transition-colors"
            >
              {t.login}
            </button>
          </motion.div>
        )}

        {/* Menu Row */}
        <div className="flex justify-start mb-4">
          <div className="relative">
            <button 
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="px-4 py-2 bg-white border border-gray-200 rounded-xl shadow-sm hover:bg-gray-50 transition-all flex items-center gap-2 group"
            >
              <Menu size={20} className="text-gray-700 group-hover:text-blue-600 transition-colors" />
              <span className="text-xs font-black text-gray-600 uppercase tracking-widest">{t.menu}</span>
            </button>

            <AnimatePresence>
              {isMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsMenuOpen(false)} />
                  <motion.div 
                    initial={{ opacity: 0, y: 10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 10, scale: 0.95 }}
                    className="absolute left-0 mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-gray-100 z-50 overflow-hidden"
                  >
                    <div className="p-3 space-y-2">
                      {/* Google Login Section */}
                      {(currentUser?.username === 'adminquanth' || isSuperAdmin) && (
                        <div className="px-2 py-1">
                          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2 flex items-center gap-2">
                            <User size={12} /> Google Account
                          </p>
                          {firebaseUser ? (
                            <div className="space-y-2">
                              <div className="flex items-center gap-3 px-3 py-2 bg-blue-50 text-blue-700 rounded-lg border border-blue-100 overflow-hidden">
                                <img src={firebaseUser.photoURL || ''} alt="" className="w-6 h-6 rounded-full" />
                                <div className="flex flex-col min-w-0">
                                  <span className="text-[10px] font-bold truncate">{firebaseUser.displayName}</span>
                                  <span className="text-[8px] opacity-70 truncate">{firebaseUser.email}</span>
                                </div>
                              </div>
                              <button 
                                onClick={handleGoogleSignOut}
                                className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 hover:bg-red-50 rounded-xl transition-colors border border-transparent hover:border-red-100"
                              >
                                <LogOut size={18} />
                                {t.signOut}
                              </button>
                            </div>
                          ) : (
                            <button 
                              onClick={handleGoogleSignIn}
                              className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-blue-600 hover:bg-blue-50 rounded-xl transition-colors border border-transparent hover:border-blue-100"
                            >
                              <LogIn size={18} />
                              {t.signInGoogle}
                            </button>
                          )}
                        </div>
                      )}

                      {(currentUser?.username === 'adminquanth' || isSuperAdmin) && <div className="h-px bg-gray-100 mx-2" />}

                      {/* Login/Logout Section */}
                      <div className="px-2 py-1">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2 flex items-center gap-2">
                          <User size={12} /> {t.login}
                        </p>
                        {isLoggedIn ? (
                          <div className="space-y-2">
                            <div className="flex items-center gap-3 px-3 py-2 bg-emerald-50 text-emerald-700 rounded-lg border border-emerald-100">
                              <CheckCircle2 size={16} />
                              <span className="text-xs font-bold uppercase tracking-tight">
                                {currentUser?.displayName || currentUser?.username || (isSuperAdmin ? 'Super Admin' : 'Admin Logged In')}
                              </span>
                            </div>
                            {(isSuperAdmin || currentUser?.username === 'adminquanth') && (
                              <button 
                                onClick={() => { setIsUserManagementModalOpen(true); setIsMenuOpen(false); }}
                                className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-blue-600 hover:bg-blue-50 rounded-xl transition-colors border border-transparent hover:border-blue-100"
                              >
                                <Users size={18} />
                                Quản lý tài khoản
                              </button>
                            )}
                            {currentUser && currentUser.id !== 'admin-hardcoded' && (
                              <button 
                                onClick={() => { setIsSelfChangePasswordModalOpen(true); setIsMenuOpen(false); }}
                                className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-gray-600 hover:bg-gray-50 rounded-xl transition-colors border border-transparent hover:border-gray-100"
                              >
                                <Lock size={18} />
                                Đổi mật khẩu
                              </button>
                            )}
                            <button 
                              onClick={handleLogout}
                              className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 hover:bg-red-50 rounded-xl transition-colors border border-transparent hover:border-red-100"
                            >
                              <LogOut size={18} />
                              {t.logout}
                            </button>
                          </div>
                        ) : (
                          <button 
                            onClick={() => { setIsLoginModalOpen(true); setIsMenuOpen(false); }}
                            className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold text-blue-600 hover:bg-blue-50 rounded-xl transition-colors border border-transparent hover:border-blue-100"
                          >
                            <User size={18} />
                            {t.login}
                          </button>
                        )}
                      </div>

                      <div className="h-px bg-gray-100 mx-2" />

                      {/* Language Section */}
                      <div className="px-2 py-1">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2 flex items-center gap-2">
                          <Languages size={12} /> {t.language}
                        </p>
                        <div className="grid grid-cols-1 gap-1">
                          {(['vi', 'en', 'ko'] as Language[]).map((lang) => (
                            <button
                              key={lang}
                              onClick={() => { setLanguage(lang); setIsMenuOpen(false); }}
                              className={`flex items-center justify-between px-4 py-2.5 text-xs font-bold rounded-xl transition-all border ${
                                language === lang 
                                  ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-100' 
                                  : 'bg-gray-50 text-gray-600 border-gray-100 hover:border-blue-200'
                              }`}
                            >
                              <span>{lang === 'vi' ? 'Tiếng Việt' : lang === 'en' ? 'English' : '한국어'}</span>
                              <span className="opacity-50 text-[10px]">{lang.toUpperCase()}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
        
        {/* Header */}
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-white p-5 rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex flex-col md:flex-row md:items-center gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
                <Package className="text-blue-600" />
                {t.title}
              </h1>
              <p className="text-gray-500 text-sm mt-1">{t.subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button 
              onClick={callGeminiAI}
              className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors shadow-sm"
            >
              <Sparkles size={16} /> {t.aiAnalysis}
            </button>
            <button onClick={exportToCSV} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors shadow-sm">
              <Download size={16} /> {t.exportCsv}
            </button>
          </div>
        </motion.div>

        {/* AI Analysis Modal */}
        <AnimatePresence>
          {isAiModalOpen && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[80vh]"
              >
                <div className="bg-indigo-600 p-4 flex items-center justify-between text-white">
                  <h3 className="font-bold flex items-center gap-2"><Sparkles size={18} /> {t.aiTitle}</h3>
                  <button onClick={() => setIsAiModalOpen(false)} className="hover:bg-indigo-500 p-1 rounded-full"><X size={20} /></button>
                </div>
                <div className="p-6 overflow-y-auto">
                  {isAiLoading ? (
                    <div className="flex flex-col items-center justify-center py-12 gap-4">
                      <Loader2 size={40} className="text-indigo-600 animate-spin" />
                      <p className="text-gray-500 animate-pulse">{t.aiLoading}</p>
                    </div>
                  ) : (
                    <div className="prose prose-sm max-w-none">
                      <Markdown>{aiResponse}</Markdown>
                    </div>
                  )}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Dashboard Table */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="px-6 py-4 bg-slate-800 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <AlertCircle size={20} className="text-orange-400" />
              {t.dashboardTitle}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50 text-xs font-semibold text-gray-600 uppercase tracking-wider text-center">
                <tr>
                  <th className="px-6 py-5 text-left">{t.nvlCode}</th>
                  <th className="px-6 py-5">{t.stock}</th>
                  <th className="px-6 py-5 text-red-600">{t.expiredQty}</th>
                  <th className="px-6 py-5">{t.safeStock}</th>
                  <th className="px-6 py-5">{t.onOrder}</th>
                  <th className="px-6 py-5">{t.leadTime}</th>
                  <th className="px-6 py-5 bg-blue-50 text-blue-800">{t.demandLeadTime}</th>
                  <th className="px-6 py-5 bg-orange-50 text-orange-800">{t.daysRemaining}</th>
                  <th className="px-6 py-5 bg-orange-50 text-orange-800">{t.exhaustionDate}</th>
                  <th className="px-6 py-5">{t.status}</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200 text-sm text-center">
                {groupedDashboardData.map((inv) => (
                  <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-6 whitespace-nowrap text-left font-bold text-gray-800 bg-gray-50/50 border-r border-gray-100">{shortenMaterialName(inv.name)}</td>
                    <td className="px-6 py-6 whitespace-nowrap">
                      <span className="font-bold text-lg text-blue-600">{inv.stock}</span>
                    </td>
                    <td className="px-6 py-6 whitespace-nowrap">
                      <span className="font-bold text-lg text-red-500">{inv.expiredStock}</span>
                    </td>
                    <td className="px-6 py-6 whitespace-nowrap">
                      <input 
                        type="number" 
                        value={inv.safeStock} 
                        disabled={!isLoggedIn}
                        onChange={(e) => {
                          // Update safeStock for all batches of this type
                          inventory.filter(i => (i.construction || (i.id.includes('1037') ? '1037' : '1010')) === inv.id).forEach(batch => {
                            handleInventoryChange(batch.id, 'safeStock', e.target.value);
                          });
                        }} 
                        className={`w-20 text-center border-b border-dashed border-gray-400 focus:outline-none focus:border-orange-500 font-semibold text-gray-500 bg-transparent ${!isLoggedIn ? 'cursor-not-allowed opacity-50' : ''}`} 
                      />
                    </td>
                    <td className="px-6 py-6 whitespace-nowrap"><span className="font-semibold text-teal-600">{inv.onOrder}</span></td>
                    <td className="px-6 py-6 whitespace-nowrap text-gray-500 font-medium">{inv.leadTime} {t.days}</td>
                    <td className="px-6 py-6 whitespace-nowrap font-bold text-blue-700 bg-blue-50/30">{inv.demandInLeadTime.toFixed(2)}</td>
                    <td className="px-6 py-6 whitespace-nowrap font-bold text-gray-800 bg-orange-50/30">
                      {inv.daysRemaining === 999 ? '> 365' : inv.daysRemaining} {t.days}
                    </td>
                    <td className="px-6 py-6 whitespace-nowrap font-bold text-red-600 bg-orange-50/30 text-[15px]">{inv.exhaustionDateStr}</td>
                    <td className="px-6 py-6 whitespace-nowrap font-bold">
                      {inv.isDanger ? (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-red-100 text-red-700"><AlertCircle size={16} /> {t.needOrder}</div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-green-100 text-green-700"><CheckCircle2 size={16} /> {t.safe}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* PPG Inventory Info Section */}
        <div className="bg-white rounded-2xl shadow-md border border-gray-100 overflow-hidden mb-8">
          <div className="px-6 py-5 bg-gradient-to-r from-teal-800 to-teal-700 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-teal-600/30 rounded-lg">
                <Package size={24} className="text-teal-100" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white tracking-tight">
                  {t.ppgInfoTitle}
                </h2>
                <p className="text-teal-100/70 text-xs font-medium uppercase tracking-wider">
                  {isLoggedIn ? "Chế độ quản trị viên (Admin Mode)" : "Chế độ xem (View Only)"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button 
                onClick={() => setShowExpired(!showExpired)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-2 transition-all border ${showExpired ? 'bg-red-500 text-white border-red-400 shadow-inner' : 'bg-white/10 hover:bg-white/20 text-white border-white/20 backdrop-blur-sm'}`}
              >
                {showExpired ? <Eye size={14} /> : <CalendarOff size={14} />}
                {showExpired ? "Ẩn hàng hết hạn" : "Hiện hàng hết hạn"}
              </button>
              {isLoggedIn && (
                <div className="flex gap-3">
                <button 
                  onClick={() => handleAddBatch('1037')}
                  className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition-all border border-white/20 backdrop-blur-sm"
                >
                  <Plus size={18} /> {t.addBatch} 1037
                </button>
                <button 
                  onClick={() => handleAddBatch('1010')}
                  className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-sm font-bold flex items-center gap-2 transition-all border border-white/20 backdrop-blur-sm"
                >
                  <Plus size={18} /> {t.addBatch} 1010
                </button>
              </div>
            )}
          </div>
        </div>
          
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-widest border-b border-slate-200">
                  <th className="px-2 py-5 text-center font-semibold">{t.nvlCode}</th>
                  <th className="px-2 py-5 font-semibold">{t.nvlName}</th>
                  <th className="px-2 py-5 font-semibold">{t.spec}</th>
                  <th className="px-2 py-5 font-semibold">{t.construction}</th>
                  <th className="px-2 py-5 font-semibold">{t.material}</th>
                  <th className="px-2 py-5 font-semibold">{t.openingStock}</th>
                  <th className="px-2 py-5 font-semibold">{t.issued}</th>
                  <th className="px-2 py-5 font-semibold">{t.received}</th>
                  <th className="px-2 py-5 font-semibold">{t.stock}</th>
                  <th className="px-2 py-5 font-semibold">{t.entryDate}</th>
                  <th className="px-2 py-5 font-semibold">{t.ppgStatus}</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {ppgTableGroups.map(([type, batches]) => {
                  return batches.map((inv, idx) => (
                    <tr key={`info-${inv.id}`} className="group hover:bg-slate-50/80 transition-colors border-b border-slate-100 last:border-0">
                      {idx === 0 && (
                        <>
                          <td rowSpan={batches.length} className="px-2 py-6 border-r border-slate-100 bg-white align-middle text-center">
                            <input 
                              type="text" 
                              value={inv.code || ''} 
                              disabled={!isLoggedIn}
                              onChange={(e) => handleGroupInfoChange(type, 'code', e.target.value)}
                              className={`w-full text-center text-slate-600 bg-transparent border-none focus:ring-2 focus:ring-teal-500 rounded p-1 text-xs h-12 ${!isLoggedIn ? 'cursor-default' : 'hover:bg-slate-50'}`}
                            />
                          </td>
                          <td rowSpan={batches.length} className="px-2 py-6 border-r border-slate-100 bg-white align-middle text-center">
                            <textarea 
                              value={inv.name} 
                              disabled={!isLoggedIn}
                              onChange={(e) => handleGroupInfoChange(type, 'name', e.target.value)}
                              className={`w-full font-bold text-slate-800 bg-transparent border-none focus:ring-2 focus:ring-teal-500 rounded p-1 resize-none h-24 text-center text-sm leading-relaxed ${!isLoggedIn ? 'cursor-default' : 'hover:bg-slate-50'}`}
                            />
                          </td>
                          <td rowSpan={batches.length} className="px-2 py-6 border-r border-slate-100 bg-white align-middle text-center">
                            <TableInput 
                              value={inv.spec || ''} 
                              disabled={!isLoggedIn}
                              onSave={(val: string) => handleGroupInfoChange(type, 'spec', val)}
                              className={`w-full text-center text-slate-600 bg-transparent border-none focus:ring-2 focus:ring-teal-500 rounded p-1 text-xs h-12 ${!isLoggedIn ? 'cursor-default' : 'hover:bg-slate-50'}`}
                            />
                          </td>
                          <td rowSpan={batches.length} className="px-2 py-6 border-r border-slate-100 bg-white align-middle text-center">
                            <TableInput 
                              value={inv.construction || ''} 
                              disabled={!isLoggedIn}
                              onSave={(val: string) => handleGroupInfoChange(type, 'construction', val)}
                              className={`w-full text-center text-slate-600 bg-transparent border-none focus:ring-2 focus:ring-teal-500 rounded p-1 text-xs h-12 ${!isLoggedIn ? 'cursor-default' : 'hover:bg-slate-50'}`}
                            />
                          </td>
                          <td rowSpan={batches.length} className="px-2 py-6 border-r border-slate-100 bg-white align-middle text-center">
                            <TableInput 
                              value={inv.material || ''} 
                              disabled={!isLoggedIn}
                              onSave={(val: string) => handleGroupInfoChange(type, 'material', val)}
                              className={`w-full text-center text-slate-600 bg-transparent border-none focus:ring-2 focus:ring-teal-500 rounded p-1 text-xs h-12 ${!isLoggedIn ? 'cursor-default' : 'hover:bg-slate-50'}`}
                            />
                          </td>
                        </>
                      )}
                      <td className="px-2 py-6 text-center">
                        <TableInput 
                          type="number" 
                          value={inv.openingStock || 0} 
                          disabled={!isLoggedIn}
                          onSave={(val: any) => handleInventoryChange(inv.id, 'openingStock', val)} 
                          className={`w-20 text-center text-base font-bold text-slate-600 bg-transparent border-none focus:ring-2 focus:ring-teal-500 rounded p-1 ${!isLoggedIn ? 'cursor-default' : 'hover:bg-slate-50'}`}
                        />
                      </td>
                      <td className="px-2 py-6 text-center bg-blue-50/20">
                        <TableInput 
                          type="number" 
                          value={inv.issued} 
                          disabled={!isLoggedIn}
                          onSave={(val: any) => {
                            const targetTotal = val === '' ? 0 : Number(val);
                            handleInventoryChange(inv.id, 'manualIssued', targetTotal - inv.autoIssued);
                          }} 
                          className={`w-20 text-center text-base font-bold text-blue-700 bg-transparent border-none focus:ring-2 focus:ring-blue-500 rounded p-1 ${!isLoggedIn ? 'cursor-default' : 'hover:bg-blue-50'}`}
                        />
                      </td>
                      <td className="px-2 py-6 text-center bg-teal-50/20">
                        <TableInput 
                          type="number" 
                          value={inv.received || 0} 
                          disabled={!isLoggedIn}
                          onSave={(val: any) => handleInventoryChange(inv.id, 'received', val)} 
                          className={`w-20 text-center text-base font-bold text-teal-600 bg-transparent border-none focus:ring-2 focus:ring-teal-500 rounded p-1 ${!isLoggedIn ? 'cursor-default' : 'hover:bg-teal-50'}`}
                        />
                      </td>
                      <td className="px-2 py-6 text-center">
                        <div className="flex flex-col items-center">
                          <span className={`text-lg font-black leading-none ${inv.expiryStatus === 'EXPIRED' ? 'text-red-500' : 'text-emerald-600'}`}>
                            {inv.stock}
                          </span>
                          {inv.expiryStatus === 'EXPIRED' && (
                            <span className="text-[10px] text-red-400 font-bold uppercase mt-1">
                              {t.statusExpired}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-6 text-center">
                        <TableInput 
                          type="text" 
                          value={inv.entryDate || ''} 
                          disabled={!isLoggedIn}
                          placeholder="DD/MM/YYYY"
                          onSave={(val: string) => handleInventoryChange(inv.id, 'entryDate', val)} 
                          className={`w-32 text-center text-slate-600 bg-transparent border-none focus:ring-2 focus:ring-teal-500 rounded p-1 text-base ${!isLoggedIn ? 'cursor-default' : 'hover:bg-slate-50'}`}
                        />
                      </td>
                      <td className="px-2 py-6">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${inv.expiryStatus === 'EXPIRED' ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-emerald-100 text-emerald-700 border border-emerald-200'}`}>
                            {inv.expiryStatus === 'EXPIRED' ? t.statusExpired : t.statusValid}
                          </span>
                          {isLoggedIn && (
                            <button 
                              onClick={() => {
                                deleteDoc(doc(db, 'inventory', inv.id))
                                  .catch(e => handleFirestoreError(e, OperationType.DELETE, `inventory/${inv.id}`));
                              }}
                              className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                              title="Xóa lô hàng"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Calendar Section */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="px-6 py-4 bg-white border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
              <CalendarDays size={20} className="text-blue-500" />
              {t.calendarTitle}
            </h2>
            <div className="flex items-center gap-4">
              <button onClick={handlePrevMonth} className="p-1.5 bg-gray-50 hover:bg-blue-50 hover:text-blue-600 rounded-lg border border-gray-200 transition-colors"><ChevronLeft size={20} /></button>
              <span className="font-bold text-gray-800 w-[140px] text-center text-lg">{currentMonthDate.toLocaleString(language === 'vi' ? 'vi-VN' : language === 'ko' ? 'ko-KR' : 'en-US', { month: 'long', year: 'numeric' })}</span>
              <button onClick={handleNextMonth} className="p-1.5 bg-gray-50 hover:bg-blue-50 hover:text-blue-600 rounded-lg border border-gray-200 transition-colors"><ChevronRight size={20} /></button>
            </div>
          </div>
          <div className="p-4 bg-gray-50/50">
            <div className="grid grid-cols-7 gap-px bg-gray-200 border border-gray-200 rounded-xl overflow-hidden">
              {(language === 'vi' ? ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] : language === 'ko' ? ['월', '화', '수', '목', '금', '토', '일'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']).map(day => (
                <div key={day} className="bg-white py-3 text-center text-xs font-bold text-gray-500 uppercase tracking-wider">{day}</div>
              ))}
              {calendarDays.map((dayInfo: any, idx: number) => {
                const dateStr = getLocalYMD(dayInfo.date);
                const isToday = dateStr === getLocalYMD(today);
                const isOffDay = isHoliday(dayInfo.date, holidays);
                const isExtraWork = isExplicitWorkDay(dayInfo.date, holidays);
                const usage = masterTimeline[dateStr];
                const dayEvents = orderEventsMap[dateStr] || [];
                
                return (
                  <div key={idx} className={`bg-white min-h-[100px] p-2 flex flex-col transition-colors hover:bg-gray-50 ${!dayInfo.isCurrentMonth ? 'bg-gray-50/50 opacity-50' : ''} ${isToday ? 'ring-2 ring-blue-500 ring-inset' : ''}`}>
                    <div className="flex justify-between items-start mb-1">
                      <span className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full ${isToday ? 'bg-blue-500 text-white' : isOffDay ? 'text-red-500 bg-red-50' : isExtraWork ? 'text-emerald-700 bg-emerald-50' : 'text-gray-700'}`}>
                        {dayInfo.date.getDate()}
                      </span>
                    </div>
                    <div className="flex-1 flex flex-col gap-1 overflow-hidden">
                      {dayEvents.map((evt: any, eIdx: number) => (
                        <div key={eIdx} className={`text-[9px] px-1 py-0.5 rounded font-bold truncate ${evt.type === 'ORDER' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
                          {evt.type === 'ORDER' ? t.order : t.arrival} {evt.name}: {evt.qty}
                        </div>
                      ))}
                      {usage?.['1037'] > 0 && (
                        <div className="text-[9px] bg-blue-100 text-blue-700 px-1 py-0.5 rounded font-bold truncate">
                          1037: {usage['1037'].toFixed(0)}
                        </div>
                      )}
                      {usage?.['1010'] > 0 && (
                        <div className="text-[9px] bg-indigo-100 text-indigo-700 px-1 py-0.5 rounded font-bold truncate">
                          1010: {usage['1010'].toFixed(0)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* PO and Special Calendar Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Bảng Đặt Hàng (PO) */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="px-6 py-4 bg-teal-700 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <ShoppingCart size={20} className="text-teal-300" /> 
                {t.poTitle}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50 text-xs font-semibold text-gray-600 uppercase tracking-wider text-center">
                  <tr>
                    <th className="px-4 py-3 text-left">{t.nvlCode}</th>
                    <th className="px-4 py-3">{t.orderDate}</th>
                    <th className="px-4 py-3">{t.onOrder}</th>
                    <th className="px-4 py-3">{t.leadTime}</th>
                    <th className="px-4 py-3 bg-teal-50">{t.expectedArrival}</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200 text-sm text-center">
                  {groupedDashboardData.map((inv) => (
                    <tr key={`order-${inv.id}`} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-bold text-gray-800 text-left">{shortenMaterialName(inv.name)}</td>
                      <td className="px-4 py-3">
                        <input 
                          type="date" 
                          value={inv.orderDate} 
                          disabled={!isLoggedIn}
                          onChange={(e) => {
                            inventory.filter(i => (i.construction || (i.id.includes('1037') ? '1037' : '1010')) === inv.id).forEach(batch => {
                              handleInventoryChange(batch.id, 'orderDate', e.target.value);
                            });
                          }} 
                          className={`px-2 py-1 border border-gray-300 rounded focus:ring-teal-500 w-[120px] text-xs ${!isLoggedIn ? 'bg-gray-50 cursor-not-allowed opacity-70' : 'bg-white'}`} 
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input 
                          type="number" 
                          value={inv.onOrder} 
                          disabled={!isLoggedIn}
                          onChange={(e) => {
                            inventory.filter(i => (i.construction || (i.id.includes('1037') ? '1037' : '1010')) === inv.id).forEach(batch => {
                              handleInventoryChange(batch.id, 'onOrder', e.target.value);
                            });
                          }} 
                          className={`w-20 text-center border-b border-dashed border-teal-400 font-bold text-teal-700 py-1 text-xs ${!isLoggedIn ? 'bg-gray-100 cursor-not-allowed opacity-70' : 'bg-teal-50/50'}`} 
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1">
                          <input 
                            type="number" 
                            value={inv.leadTime} 
                            disabled={!isLoggedIn}
                            onChange={(e) => {
                              inventory.filter(i => (i.construction || (i.id.includes('1037') ? '1037' : '1010')) === inv.id).forEach(batch => {
                                handleInventoryChange(batch.id, 'leadTime', e.target.value);
                              });
                            }} 
                            className={`w-12 text-center border-b border-dashed border-gray-400 focus:outline-none focus:border-teal-500 font-semibold text-gray-700 bg-transparent text-xs ${!isLoggedIn ? 'cursor-not-allowed opacity-50' : ''}`}
                          />
                          <span className="text-gray-500 text-[10px]">{t.days}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-bold text-teal-800 bg-teal-50/50 text-xs">
                        <div className="flex items-center justify-center gap-2">
                          <span>{(inv.orderDate && Number(inv.onOrder) > 0) ? calculateExpectedDate(inv.orderDate, inv.leadTime) : '-'}</span>
                          {isLoggedIn && Number(inv.onOrder) > 0 && (
                            <button 
                              onClick={() => {
                                handleConfirmArrival(inv.id, Number(inv.onOrder));
                              }}
                              className="p-1 bg-teal-600 text-white rounded hover:bg-teal-700 transition-colors shadow-sm"
                              title="Xác nhận đã nhận hàng"
                            >
                              <Check size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bảng Ngày Nghỉ Lễ / Dừng Máy / Làm Bù */}
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="px-6 py-4 bg-purple-700 border-b border-gray-100 flex items-center justify-between">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <CalendarDays size={20} className="text-purple-300" /> 
                {t.specialCalendarTitle}
              </h2>
            </div>
            <div className="p-4 bg-purple-50/50 border-b border-gray-100">
              <form onSubmit={handleAddHoliday} className="flex flex-wrap gap-2">
                <select 
                  value={newHoliday.type} 
                  disabled={!isLoggedIn}
                  onChange={e => setNewHoliday({...newHoliday, type: e.target.value})} 
                  className={`px-2 py-1.5 border border-gray-300 rounded text-xs bg-white font-semibold ${!isLoggedIn ? 'cursor-not-allowed opacity-50' : ''}`}
                >
                  <option value="OFF">{t.holidayOff}</option>
                  <option value="WORK">{t.holidayWork}</option>
                </select>
                <input 
                  required 
                  type="date" 
                  disabled={!isLoggedIn}
                  value={newHoliday.start} 
                  onChange={e => setNewHoliday({...newHoliday, start: e.target.value})} 
                  className={`px-2 py-1.5 border border-gray-300 rounded text-xs w-[115px] ${!isLoggedIn ? 'cursor-not-allowed opacity-50' : ''}`} 
                />
                <input 
                  required 
                  type="date" 
                  disabled={!isLoggedIn}
                  value={newHoliday.end} 
                  onChange={e => setNewHoliday({...newHoliday, end: e.target.value})} 
                  className={`px-2 py-1.5 border border-gray-300 rounded text-xs w-[115px] ${!isLoggedIn ? 'cursor-not-allowed opacity-50' : ''}`} 
                />
                <input 
                  type="text" 
                  disabled={!isLoggedIn}
                  placeholder={`${t.reason}...`} 
                  value={newHoliday.desc} 
                  onChange={e => setNewHoliday({...newHoliday, desc: e.target.value})} 
                  className={`flex-1 min-w-[120px] px-3 py-1.5 border border-gray-300 rounded text-xs ${!isLoggedIn ? 'cursor-not-allowed opacity-50' : ''}`}
                />
                <button 
                  type="submit" 
                  disabled={!isLoggedIn}
                  className={`bg-purple-600 text-white px-3 py-1.5 rounded hover:bg-purple-700 transition-colors ${!isLoggedIn ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  <Plus size={16}/>
                </button>
              </form>
            </div>
            <div className="overflow-y-auto max-h-[200px]">
              <table className="min-w-full divide-y divide-gray-200">
                <tbody className="bg-white divide-y divide-gray-200 text-xs">
                  {holidays.length === 0 && (
                    <tr><td colSpan={6} className="text-center py-4 text-gray-400">Chưa có lịch đặc biệt nào.</td></tr>
                  )}
                  {holidays.map(h => (
                    <tr key={h.id} className="hover:bg-gray-50">
                      <td className="px-3 py-2 font-semibold">
                        <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${h.type === 'WORK' ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'}`}>
                          {h.type === 'WORK' ? t.holidayWork : t.holidayOff}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-semibold text-gray-800">{h.start}</td>
                      <td className="px-1 py-2 text-gray-400">➔</td>
                      <td className="px-3 py-2 font-semibold text-gray-800">{h.end}</td>
                      <td className="px-3 py-2 text-gray-600 truncate max-w-[150px]">{h.desc}</td>
                      <td className="px-3 py-2 text-right">
                        <button 
                          onClick={() => isLoggedIn && handleDeleteHoliday(h.id)} 
                          disabled={!isLoggedIn}
                          className={`text-red-400 hover:text-red-600 p-1 transition-colors ${!isLoggedIn ? 'opacity-30 cursor-not-allowed' : ''}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Production Lots Table */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="px-6 py-4 bg-white border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2"><CalendarDays size={20} className="text-blue-500" /> {t.productionPlan}</h2>
            <button 
              onClick={() => isLoggedIn ? setIsAddLotModalOpen(true) : setIsLoginModalOpen(true)} 
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-sm font-semibold shadow-sm"
            >
              <Plus size={16} /> {t.addModel}
            </button>
          </div>
          <div className="overflow-x-auto max-h-[500px]">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50 text-[11px] font-bold text-gray-600 uppercase tracking-wider text-center sticky top-0 z-10 shadow-sm">
                <tr>
                  <th className="px-2 py-3 border-b border-r border-gray-200 bg-gray-100 w-[40px]">{t.stt}</th>
                  <th className="px-2 py-3 text-left border-b border-r border-gray-200 bg-gray-100">{t.lotNum}</th>
                  <th className="px-2 py-3 text-left border-b border-r border-gray-200 bg-gray-100">{t.model}</th>
                  <th className="px-1 py-3 border-b border-r border-gray-200 bg-gray-100">{t.input}</th>
                  <th className="px-1 py-3 border-b border-r border-gray-200 bg-gray-100">{t.output}</th>
                  <th className="px-1 py-3 border-b border-r border-gray-200 bg-gray-100" title="Panel">{t.pnl}</th>
                  <th className="px-1 py-3 border-b border-r border-gray-200 bg-gray-100" title="Số tầng IVH">{t.ivh}</th>
                  <th className="px-1 py-3 border-b border-r border-gray-200 bg-gray-100" title="Số tầng STO">{t.sto}</th>
                  <th className="px-2 py-3 border-b border-r border-blue-200 bg-blue-50 text-blue-800">{t.total1037}</th>
                  <th className="px-2 py-3 border-b border-r border-indigo-200 bg-indigo-50 text-indigo-800">{t.total1010}</th>
                  <th className="px-2 py-3 border-b border-r border-emerald-200 bg-emerald-50 text-emerald-800">{t.actual1037}</th>
                  <th className="px-2 py-3 border-b border-r border-teal-200 bg-teal-50 text-teal-800">{t.actual1010}</th>
                  <th className="px-2 py-3 border-b border-r border-gray-200 bg-gray-100">{t.lotStatus}</th>
                  <th className="px-2 py-3 border-b border-r border-gray-200 bg-gray-100">{t.detail}</th>
                  <th className="px-2 py-3 border-b border-gray-200 bg-gray-100 text-center">{t.delete}</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200 text-[11px] text-center">
                {processedLots.map((lot, index) => (
                  <tr key={lot.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-2 py-1.5 font-bold text-gray-500 border-r border-gray-100 bg-gray-50/50">{index + 1}</td>
                    <td className="px-1 py-1.5 text-left border-r border-gray-100">
                      <input 
                        type="text" 
                        value={lot.lotNumber} 
                        disabled={!isLoggedIn}
                        onChange={(e) => handleLotChange(lot.id, 'lotNumber', e.target.value)} 
                        className={`w-[45px] font-bold text-blue-800 bg-transparent border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-500 rounded px-1 py-0.5 focus:outline-none ${!isLoggedIn ? 'cursor-not-allowed opacity-70' : ''}`} 
                      />
                    </td>
                    <td className="px-1 py-1.5 text-left border-r border-gray-100">
                      <input 
                        type="text" 
                        value={lot.model} 
                        disabled={!isLoggedIn}
                        onChange={(e) => handleLotChange(lot.id, 'model', e.target.value)} 
                        className={`w-full min-w-[150px] font-mono font-medium text-gray-700 bg-transparent border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-500 rounded px-1 py-0.5 focus:outline-none ${!isLoggedIn ? 'cursor-not-allowed opacity-70' : ''}`} 
                      />
                    </td>
                    <td className="px-1 py-1.5 border-r border-gray-100">
                      <input 
                        type="date" 
                        value={lot.input ? lot.input.split('/').reverse().join('-') : ''} 
                        disabled={!isLoggedIn}
                        onChange={(e) => handleLotDateChange(lot.id, 'input', e.target.value)} 
                        className={`w-[95px] mx-auto bg-transparent text-gray-700 border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-500 rounded px-1 py-0.5 focus:outline-none ${!isLoggedIn ? 'cursor-not-allowed opacity-70' : ''}`} 
                      />
                    </td>
                    <td className="px-1 py-1.5 border-r border-gray-100">
                      <input 
                        type="date" 
                        value={lot.output ? lot.output.split('/').reverse().join('-') : ''} 
                        disabled={!isLoggedIn}
                        onChange={(e) => handleLotDateChange(lot.id, 'output', e.target.value)} 
                        className={`w-[95px] mx-auto bg-transparent text-gray-700 border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-500 rounded px-1 py-0.5 focus:outline-none ${!isLoggedIn ? 'cursor-not-allowed opacity-70' : ''}`} 
                      />
                    </td>
                    <td className="px-1 py-1.5 bg-gray-50 border-r border-gray-100">
                      <input 
                        type="number" 
                        value={lot.pnl} 
                        disabled={!isLoggedIn}
                        onChange={(e) => handleLotChange(lot.id, 'pnl', e.target.value)} 
                        className={`w-full max-w-[50px] mx-auto text-center font-bold text-emerald-600 bg-transparent border border-transparent hover:border-emerald-300 focus:bg-white focus:border-emerald-500 rounded px-1 py-0.5 focus:outline-none ${!isLoggedIn ? 'cursor-not-allowed opacity-70' : ''}`} 
                      />
                    </td>
                    <td className="px-1 py-1.5 bg-gray-50 border-r border-gray-100">
                      <input 
                        type="number" 
                        value={lot.ivh} 
                        disabled={!isLoggedIn}
                        onChange={(e) => handleLotChange(lot.id, 'ivh', e.target.value)} 
                        className={`w-full max-w-[50px] mx-auto text-center text-gray-600 bg-transparent border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-500 rounded px-1 py-0.5 focus:outline-none ${!isLoggedIn ? 'cursor-not-allowed opacity-70' : ''}`} 
                      />
                    </td>
                    <td className="px-1 py-1.5 bg-gray-50 border-r border-gray-200">
                      <input 
                        type="number" 
                        value={lot.sto} 
                        disabled={!isLoggedIn}
                        onChange={(e) => handleLotChange(lot.id, 'sto', e.target.value)} 
                        className={`w-full max-w-[50px] mx-auto text-center text-gray-600 bg-transparent border border-transparent hover:border-gray-300 focus:bg-white focus:border-blue-500 rounded px-1 py-0.5 focus:outline-none ${!isLoggedIn ? 'cursor-not-allowed opacity-70' : ''}`} 
                      />
                    </td>
                    
                    <td className="px-1 py-1.5 bg-blue-50/40 border-r border-blue-200">
                      <div className="flex flex-col items-center">
                        <span className="text-center font-bold text-blue-700 py-0.5">{lot.calculatedTotal1037}</span>
                      </div>
                    </td>
                    
                    <td className="px-1 py-1.5 bg-indigo-50/40 border-r border-indigo-200">
                      <div className="flex flex-col items-center">
                        <span className="text-center font-bold text-indigo-700 py-0.5">{lot.calculatedTotal1010}</span>
                      </div>
                    </td>
                    
                    <td className="px-1 py-1.5 bg-emerald-50/40 border-r border-emerald-200">
                      <div className="flex flex-col items-center">
                        <span className="text-center font-bold text-emerald-700 py-0.5">{lot.autoActual1037}</span>
                      </div>
                    </td>
                    
                    <td className="px-1 py-1.5 bg-teal-50/40 border-r border-teal-200">
                      <div className="flex flex-col items-center">
                        <span className="text-center font-bold text-teal-700 py-0.5">{lot.autoActual1010}</span>
                      </div>
                    </td>
                    
                    <td className="px-1 py-1.5 border-r border-gray-100">
                      <div className="flex flex-col items-center">
                        {(() => {
                          const currentStage = lot.scheduleArray.find((s: any) => s.date.getTime() > today.getTime()) || lot.scheduleArray[lot.scheduleArray.length - 1];
                          const status = currentStage?.status || 'Valid';
                          return (
                            <span className={`font-bold text-[10px] px-2 py-0.5 rounded-full ${
                              status === 'Hold' ? 'text-red-700 bg-red-100' : 
                              status === 'Expired' ? 'text-yellow-700 bg-yellow-100' : 
                              'text-emerald-700 bg-emerald-100'
                            }`}>
                              {status === 'Hold' ? t.statusHold : 
                               status === 'Expired' ? t.statusExpired : 
                               t.statusValid}
                            </span>
                          );
                        })()}
                      </div>
                    </td>
                    
                    <td className="px-2 py-1.5 text-center border-r border-gray-100">
                      <button onClick={() => setSelectedLotId(lot.id)} className="text-blue-500 hover:text-blue-700 hover:bg-blue-100 p-1.5 rounded transition-colors inline-flex justify-center items-center" title="Xem chi tiết các mốc chạy hàng">
                        <Eye size={16} />
                      </button>
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button 
                        onClick={() => isLoggedIn && handleDeleteLot(lot.id)} 
                        disabled={!isLoggedIn}
                        className={`text-red-400 hover:text-red-600 hover:bg-red-50 p-1.5 rounded transition-colors inline-flex justify-center items-center ${!isLoggedIn ? 'opacity-30 cursor-not-allowed' : ''}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Lot Schedule Detail Modal */}
        <AnimatePresence>
          {selectedLotDetails && (
            <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                className="bg-white rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]"
              >
                <div className="bg-blue-600 p-4 flex items-center justify-between text-white">
                  <h3 className="font-bold flex items-center gap-2">
                    <CalendarDays size={18} />
                    {t.lotDetail} {selectedLotDetails.lotNumber}
                  </h3>
                  <button onClick={() => setSelectedLotId(null)} className="hover:bg-blue-500 p-1 rounded-full"><X size={20} /></button>
                </div>
                
                <div className="p-4 bg-gray-50 border-b border-gray-200 grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  <div><p className="text-gray-500">{t.model}</p><p className="font-bold">{selectedLotDetails.model}</p></div>
                  <div><p className="text-gray-500">{t.input}</p><p className="font-bold">{selectedLotDetails.input}</p></div>
                  <div><p className="text-gray-500">{t.pnl}</p><p className="font-bold">{selectedLotDetails.pnl}</p></div>
                  <div><p className="text-gray-500">{t.sto}</p><p className="font-bold">{selectedLotDetails.sto}</p></div>
                  <div><p className="text-gray-500">Total PPG (Expected | Actual)</p><p className="font-bold">1037: {selectedLotDetails.calculatedTotal1037} | {selectedLotDetails.actual1037 || 0}</p><p className="font-bold text-indigo-700">1010: {selectedLotDetails.calculatedTotal1010} | {selectedLotDetails.actual1010 || 0}</p></div>
                </div>

                <div className="overflow-y-auto flex-1">
                  <table className="min-w-full divide-y divide-gray-200">
                    <thead className="bg-gray-100 text-[10px] font-bold text-gray-600 uppercase sticky top-0">
                      <tr>
                        <th className="px-4 py-3 text-left">Date (Custom)</th>
                        <th className="px-4 py-3 text-left">PPG Type</th>
                        <th className="px-4 py-3 text-left">{t.stage}</th>
                        <th className="px-4 py-3 text-left">{t.currentStatus}</th>
                        <th className="px-4 py-3 text-left">{t.pnl}</th>
                        <th className="px-4 py-3 text-left">{t.lotStatus}</th>
                        <th className="px-4 py-3 text-right">{t.consumption}</th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-gray-100 text-xs">
                      {selectedLotDetails.scheduleArray.map((entry: any, idx: number) => {
                        const isDone = entry.date.getTime() <= today.getTime() && entry.status !== 'Hold';
                        return (
                          <tr key={idx} className={`hover:bg-blue-50/30 transition-colors ${isDone ? 'bg-emerald-50/30' : ''}`}>
                            <td className="px-4 py-2 flex items-center gap-2">
                              {isDone && (
                                <span title="Nhấn để hoàn tác hoàn thành">
                                  <CheckCircle2 
                                    size={14} 
                                    className="text-emerald-500 shrink-0 cursor-pointer hover:scale-110 transition-transform" 
                                    onClick={() => handleToggleStageStatus(selectedLotDetails.id, entry.stage, entry.fieldKey, true, getStageStatusLabel(idx, selectedLotDetails.scheduleArray))}
                                  />
                                </span>
                              )}
                              <input
                                type="date"
                                value={getLocalYMD(entry.date)}
                                disabled={!isLoggedIn}
                                onChange={(e) => handleStageDateChange(selectedLotDetails.id, entry.fieldKey, entry.stage, e.target.value)}
                                className={`border rounded px-2 py-1 text-xs focus:ring-2 focus:ring-blue-500 outline-none ${entry.isCustom ? 'border-orange-300 bg-orange-50 font-bold' : 'border-gray-200'} ${!isLoggedIn ? 'cursor-not-allowed opacity-70' : ''} ${isDone ? 'text-emerald-700' : ''}`}
                              />
                            </td>
                            <td className="px-4 py-2">
                              <select
                                value={entry.type}
                                disabled={!isLoggedIn}
                                onChange={(e) => handleStagePpgTypeChange(selectedLotDetails.id, entry.stage, e.target.value as '1010' | '1037')}
                                className={`bg-white border border-gray-300 rounded px-1 py-0.5 focus:ring-2 focus:ring-blue-500 outline-none text-[10px] font-bold ${entry.type === '1037' ? 'text-blue-600' : 'text-indigo-600'} ${isDone ? 'opacity-70' : ''}`}
                              >
                                <option value="1037">1037</option>
                                <option value="1010">1010</option>
                              </select>
                            </td>
                            <td className={`px-4 py-2 ${isDone ? 'text-emerald-700 font-medium' : 'text-gray-700'}`}>{entry.stage}</td>
                            <td className="px-4 py-2">
                              {(() => {
                                const statusLabel = getStageStatusLabel(idx, selectedLotDetails.scheduleArray);
                                // Find the first stage that is NOT done
                                const firstNotDoneIdx = selectedLotDetails.scheduleArray.findIndex((s: any) => {
                                  const sIsDone = s.date.getTime() <= today.getTime() && s.status !== 'Hold';
                                  return !sIsDone;
                                });
                                
                                if (firstNotDoneIdx === -1) {
                                  // All are done
                                  return (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                      {t.statusDone}
                                    </span>
                                  );
                                }
                                
                                if (idx < firstNotDoneIdx) {
                                  return (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                      {t.statusDone}
                                    </span>
                                  );
                                }
                                
                                if (idx === firstNotDoneIdx) {
                                  return (
                                    <span 
                                      onClick={() => handleToggleStageStatus(selectedLotDetails.id, entry.stage, entry.fieldKey, false, statusLabel)}
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer hover:bg-opacity-80 transition-all ${
                                        statusLabel === t.statusOngoing ? 'bg-blue-100 text-blue-700 hover:bg-blue-200' :
                                        statusLabel === t.statusBuilding ? 'bg-indigo-100 text-indigo-700 hover:bg-indigo-200' :
                                        statusLabel === t.statusTopBot ? 'text-purple-700 bg-purple-100 hover:bg-purple-200' :
                                        'bg-gray-100 text-gray-700'
                                      }`}
                                    >
                                      {statusLabel}
                                    </span>
                                  );
                                }
                                
                                return null; // idx > firstNotDoneIdx
                              })()}
                            </td>
                            <td className={`px-4 py-2 ${isDone ? 'text-emerald-700 font-medium' : 'text-gray-700'}`}>
                              <input
                                type="number"
                                value={entry.pnl}
                                disabled={!isLoggedIn}
                                onChange={(e) => handleStagePnlChange(selectedLotDetails.id, entry.stage, e.target.value)}
                                className="w-16 text-center border border-gray-300 rounded px-1 py-0.5 focus:ring-2 focus:ring-emerald-500 outline-none font-bold text-emerald-600"
                              />
                            </td>
                            <td className="px-4 py-2">
                              <select
                                value={entry.status || 'Valid'}
                                disabled={!isLoggedIn}
                                onChange={(e) => handleStageStatusChange(selectedLotDetails.id, entry.stage, e.target.value as any)}
                                className={`bg-white border border-gray-300 rounded px-1 py-0.5 focus:ring-2 focus:ring-blue-500 outline-none text-[10px] font-bold ${
                                  (entry.status || 'Valid') === 'Hold' ? 'text-red-600' : 
                                  (entry.status || 'Valid') === 'Expired' ? 'text-yellow-600' : 
                                  'text-emerald-600'
                                }`}
                              >
                                <option value="Hold">{t.statusHold}</option>
                                <option value="Valid">{t.statusValid}</option>
                                <option value="Expired">{t.statusExpired}</option>
                              </select>
                            </td>
                            <td className={`px-4 py-2 text-right font-bold ${isDone ? 'text-emerald-700' : ''}`}>
                              {entry.stage === 'Inner Layer (Hot Press 1st)' ? (
                                <input
                                  type="number"
                                  value={selectedLotDetails.qty1037}
                                  disabled={!isLoggedIn}
                                  onChange={(e) => handleLotChange(selectedLotDetails.id, 'qty1037', e.target.value)}
                                  className="w-20 text-right border border-gray-300 rounded px-1 py-0.5 focus:ring-2 focus:ring-blue-500 outline-none"
                                />
                              ) : (
                                entry.type === '1037' ? entry.qty1037.toFixed(0) : entry.qty1010.toFixed(0)
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Add Lot Modal */}
        <AnimatePresence>
          {isAddLotModalOpen && (
            <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
              <motion.div 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden"
              >
                <div className="bg-blue-600 p-4 flex items-center justify-between text-white">
                  <h3 className="font-bold flex items-center gap-2"><Plus size={18} /> {t.addLotTitle}</h3>
                  <div className="flex items-center gap-2">
                    <input 
                      type="file" 
                      accept="image/*" 
                      className="hidden" 
                      ref={fileInputRef} 
                      onChange={handleScanImage}
                    />
                    <button 
                      type="button"
                      disabled={isScanning}
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1.5 bg-white/20 hover:bg-white/30 text-white px-3 py-1 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      {isScanning ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                      {isScanning ? t.scanning : t.scan}
                    </button>
                    <button onClick={() => setIsAddLotModalOpen(false)} className="hover:bg-blue-500 p-1 rounded-full"><X size={20} /></button>
                  </div>
                </div>
                <form onSubmit={handleAddLot} className="p-6 space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.lotNum}</label>
                      <input required type="text" value={newLot.lotNumber} onChange={e => setNewLot({...newLot, lotNumber: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={t.placeholderLot} />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.model}</label>
                      <input required type="text" value={newLot.model} onChange={e => setNewLot({...newLot, model: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" placeholder={t.placeholderModel} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.input}</label>
                      <input required type="date" value={newLot.input} onChange={e => setNewLot({...newLot, input: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.output}</label>
                      <input required type="date" value={newLot.output} onChange={e => setNewLot({...newLot, output: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.pnl}</label>
                      <input required type="number" value={newLot.pnl || ''} onChange={e => setNewLot({...newLot, pnl: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.lotStatus}</label>
                      <select 
                        value={newLot.lotStatus} 
                        onChange={e => setNewLot({...newLot, lotStatus: e.target.value})}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none font-bold text-sm"
                      >
                        <option value="Hold">{t.statusHold}</option>
                        <option value="Valid">{t.statusValid}</option>
                        <option value="Expired">{t.statusExpired}</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.ivh}</label>
                        <input required type="number" value={newLot.ivh || ''} onChange={e => setNewLot({...newLot, ivh: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.sto}</label>
                        <input required type="number" value={newLot.sto || ''} onChange={e => setNewLot({...newLot, sto: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.inner1037}</label>
                      <input required type="number" value={newLot.qty1037} onChange={e => setNewLot({...newLot, qty1037: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.actual1037} (ea)</label>
                      <input type="number" value={newLot.actual1037} onChange={e => setNewLot({...newLot, actual1037: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.actual1010} (ea)</label>
                      <input type="number" value={newLot.actual1010} onChange={e => setNewLot({...newLot, actual1010: e.target.value})} className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" />
                    </div>
                  </div>
                  <div className="pt-4 flex justify-end gap-3">
                    <button type="button" onClick={() => setIsAddLotModalOpen(false)} className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg transition-colors">{t.cancel}</button>
                    <button type="submit" className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-bold">{t.save}</button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
 
        {/* Login Modal */}
        <AnimatePresence>
          {isLoginModalOpen && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
              <motion.div 
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden"
              >
                <div className="bg-gray-800 p-4 flex items-center justify-between text-white">
                  <h3 className="font-bold flex items-center gap-2"><User size={18} /> {t.login}</h3>
                  <button onClick={() => setIsLoginModalOpen(false)} className="hover:bg-gray-700 p-1 rounded-full"><X size={20} /></button>
                </div>
                <form onSubmit={handleLogin} className="p-6 space-y-4">
                  {/* Google Login Hidden for regular users */}
                  {/* <button 
                    type="button"
                    onClick={handleGoogleSignIn}
                    className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-bold text-gray-700 bg-white border-2 border-gray-100 hover:bg-gray-50 rounded-xl transition-all shadow-sm mb-2"
                  >
                    <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" className="w-5 h-5" />
                    {t.signInGoogle}
                  </button>

                  <div className="relative flex items-center py-2">
                    <div className="flex-grow border-t border-gray-100"></div>
                    <span className="flex-shrink mx-4 text-[10px] font-black text-gray-300 uppercase tracking-widest">Hoặc Admin</span>
                    <div className="flex-grow border-t border-gray-100"></div>
                  </div> */}

                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.username}</label>
                    <input 
                      autoFocus
                      required 
                      type="text" 
                      value={loginForm.username} 
                      onChange={e => setLoginForm({...loginForm, username: e.target.value})} 
                      className="w-full px-4 py-2.5 border-2 border-gray-100 rounded-xl focus:border-blue-500 outline-none transition-all"
                      placeholder="admin"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">{t.password}</label>
                    <div className="relative">
                      <input 
                        required 
                        type={showPassword ? "text" : "password"} 
                        value={loginForm.password} 
                        onChange={e => setLoginForm({...loginForm, password: e.target.value})} 
                        className="w-full px-4 py-2.5 border-2 border-gray-100 rounded-xl focus:border-blue-500 outline-none transition-all pr-12"
                        placeholder="••••••••"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                  <div className="flex gap-3 pt-2">
                    <button type="button" onClick={() => setIsLoginModalOpen(false)} className="flex-1 px-4 py-2.5 text-gray-600 hover:bg-gray-100 rounded-xl transition-colors font-bold">{t.cancel}</button>
                    <button type="submit" className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors font-bold shadow-lg shadow-blue-200">{t.login}</button>
                  </div>
                </form>
              </motion.div>
            </div>
          )}

          {isUserManagementModalOpen && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/40 backdrop-blur-sm"
                onClick={() => setIsUserManagementModalOpen(false)}
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden"
              >
                <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center text-blue-600">
                      <User size={20} />
                    </div>
                    <div>
                      <h2 className="text-xl font-black text-gray-800 uppercase tracking-tight">Quản lý tài khoản</h2>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Admin Control Panel</p>
                    </div>
                  </div>
                  <button onClick={() => setIsUserManagementModalOpen(false)} className="p-2 hover:bg-gray-200 rounded-full transition-colors">
                    <X size={20} className="text-gray-400" />
                  </button>
                </div>

                <div className="p-6 max-h-[70vh] overflow-y-auto">
                  <div className="space-y-6">
                    {/* Create New User Form */}
                    <div className="bg-blue-50/50 p-4 rounded-2xl border border-blue-100">
                      <h3 className="text-sm font-black text-blue-800 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <Plus size={16} /> Tạo tài khoản mới
                      </h3>
                      <form onSubmit={(e) => {
                        e.preventDefault();
                        const formData = new FormData(e.currentTarget);
                        handleCreateUser({
                          username: formData.get('username') as string,
                          password: formData.get('password') as string,
                          displayName: formData.get('displayName') as string,
                          role: formData.get('role') as 'admin' | 'user'
                        });
                        e.currentTarget.reset();
                      }} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <input name="username" placeholder="Tên đăng nhập" required className="px-4 py-2 rounded-xl border-2 border-white focus:border-blue-400 outline-none transition-all" />
                        <input name="password" type="password" placeholder="Mật khẩu" required className="px-4 py-2 rounded-xl border-2 border-white focus:border-blue-400 outline-none transition-all" />
                        <input name="displayName" placeholder="Tên hiển thị" className="px-4 py-2 rounded-xl border-2 border-white focus:border-blue-400 outline-none transition-all" />
                        <select name="role" className="px-4 py-2 rounded-xl border-2 border-white focus:border-blue-400 outline-none transition-all bg-white">
                          <option value="user">User</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button type="submit" className="md:col-span-2 py-3 bg-blue-600 text-white font-black uppercase tracking-widest rounded-xl hover:bg-blue-700 transition-all shadow-lg shadow-blue-200">
                          Thêm tài khoản
                        </button>
                      </form>
                    </div>

                    {/* User List */}
                    <div className="space-y-3">
                      <h3 className="text-sm font-black text-gray-400 uppercase tracking-widest flex items-center gap-2">
                        <Users size={16} /> Danh sách tài khoản ({users.length})
                      </h3>
                      <div className="grid gap-3">
                        {users.map(u => (
                          <div key={u.id} className="flex items-center justify-between p-4 bg-white border-2 border-gray-50 rounded-2xl hover:border-blue-100 transition-all group">
                            <div className="flex items-center gap-4">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black ${u.role === 'admin' ? 'bg-amber-100 text-amber-600' : 'bg-gray-100 text-gray-600'}`}>
                                {u.username[0].toUpperCase()}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-gray-800">{u.displayName || u.username}</span>
                                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-tighter ${u.role === 'admin' ? 'bg-amber-100 text-amber-700' : 'bg-gray-100 text-gray-600'}`}>
                                    {u.role}
                                  </span>
                                </div>
                                <p className="text-xs text-gray-400 font-mono">@{u.username}</p>
                              </div>
                            </div>
                            <div className="flex items-center gap-4">
                              {editingPasswordUserId === u.id ? (
                                <div className="flex items-center gap-2">
                                  <input 
                                    type="text"
                                    value={newPasswordInput}
                                    onChange={e => setNewPasswordInput(e.target.value)}
                                    className="px-3 py-1.5 text-xs font-mono border-2 border-blue-100 rounded-xl outline-none focus:border-blue-400 w-32"
                                    placeholder="Mật khẩu mới"
                                    autoFocus
                                  />
                                  <button 
                                    onClick={() => {
                                      if (newPasswordInput.length < 4) {
                                        alert('Mật khẩu phải có ít nhất 4 ký tự.');
                                        return;
                                      }
                                      handleUpdateUser(u.id, { password: newPasswordInput });
                                      setEditingPasswordUserId(null);
                                      setNewPasswordInput('');
                                    }}
                                    className="p-1.5 text-green-600 hover:bg-green-50 rounded-lg"
                                    title="Lưu"
                                  >
                                    <Check size={16} />
                                  </button>
                                  <button 
                                    onClick={() => {
                                      setEditingPasswordUserId(null);
                                      setNewPasswordInput('');
                                    }}
                                    className="p-1.5 text-gray-400 hover:bg-gray-100 rounded-lg"
                                    title="Hủy"
                                  >
                                    <X size={16} />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  {u.password && (
                                    <div className="flex items-center gap-2 bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-100">
                                      <span className="text-xs font-mono text-gray-600">
                                        {visibleUserPasswords.has(u.id) ? u.password : '••••••••'}
                                      </span>
                                      <button 
                                        onClick={() => {
                                          const next = new Set(visibleUserPasswords);
                                          if (next.has(u.id)) next.delete(u.id);
                                          else next.add(u.id);
                                          setVisibleUserPasswords(next);
                                        }}
                                        className="text-gray-400 hover:text-blue-600 transition-colors"
                                      >
                                        {visibleUserPasswords.has(u.id) ? <EyeOff size={14} /> : <Eye size={14} />}
                                      </button>
                                    </div>
                                  )}
                                  <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                    <button 
                                      onClick={() => {
                                        setEditingPasswordUserId(u.id);
                                        setNewPasswordInput(u.password);
                                      }}
                                      className="p-2 text-blue-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                                      title="Đổi mật khẩu"
                                    >
                                      <Lock size={18} />
                                    </button>
                                    <button 
                                      onClick={() => handleDeleteUser(u.id)}
                                      className="p-2 text-red-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all"
                                      title="Xóa tài khoản"
                                    >
                                      <Trash2 size={18} />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>
          )}

          {isSelfChangePasswordModalOpen && (
            <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="absolute inset-0 bg-black/40 backdrop-blur-sm"
                onClick={() => setIsSelfChangePasswordModalOpen(false)}
              />
              <motion.div 
                initial={{ scale: 0.9, opacity: 0, y: 20 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 20 }}
                className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden"
              >
                <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center text-amber-600">
                      <Lock size={20} />
                    </div>
                    <div>
                      <h2 className="text-xl font-black text-gray-800 uppercase tracking-tight">Đổi mật khẩu</h2>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-widest">Change Password</p>
                    </div>
                  </div>
                  <button onClick={() => setIsSelfChangePasswordModalOpen(false)} className="p-2 hover:bg-gray-200 rounded-full transition-colors">
                    <X size={20} className="text-gray-400" />
                  </button>
                </div>

                <div className="p-6 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Mật khẩu hiện tại</label>
                    <input 
                      type="password"
                      value={selfPasswordForm.current}
                      onChange={e => setSelfPasswordForm({...selfPasswordForm, current: e.target.value})}
                      className="w-full px-4 py-2.5 border-2 border-gray-100 rounded-xl focus:border-blue-500 outline-none transition-all"
                      placeholder="••••••••"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Mật khẩu mới</label>
                    <input 
                      type="password"
                      value={selfPasswordForm.new}
                      onChange={e => setSelfPasswordForm({...selfPasswordForm, new: e.target.value})}
                      className="w-full px-4 py-2.5 border-2 border-gray-100 rounded-xl focus:border-blue-500 outline-none transition-all"
                      placeholder="••••••••"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Xác nhận mật khẩu mới</label>
                    <input 
                      type="password"
                      value={selfPasswordForm.confirm}
                      onChange={e => setSelfPasswordForm({...selfPasswordForm, confirm: e.target.value})}
                      className="w-full px-4 py-2.5 border-2 border-gray-100 rounded-xl focus:border-blue-500 outline-none transition-all"
                      placeholder="••••••••"
                    />
                  </div>
                  <div className="flex gap-3 pt-2">
                    <button type="button" onClick={() => setIsSelfChangePasswordModalOpen(false)} className="flex-1 px-4 py-2.5 text-gray-600 hover:bg-gray-100 rounded-xl transition-colors font-bold">Hủy</button>
                    <button 
                      onClick={handleSelfChangePassword}
                      className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors font-bold shadow-lg shadow-blue-200"
                    >
                      Cập nhật
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      </div>
      {/* Custom Confirmation Dialog */}
      <AnimatePresence>
        {confirmDialog.isOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
              className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden"
            >
              <div className="p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-2">{confirmDialog.title}</h3>
                <p className="text-sm text-gray-600 mb-6">{confirmDialog.message}</p>
                <div className="flex gap-3">
                  <button 
                    onClick={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
                    className="flex-1 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-bold transition-colors"
                  >
                    Hủy
                  </button>
                  <button 
                    onClick={confirmDialog.onConfirm}
                    className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold transition-colors shadow-lg shadow-blue-200"
                  >
                    Xác nhận
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Notification Overlay */}
      <AnimatePresence>
        {notification && (
          <motion.div 
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 20, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            className="fixed top-0 left-1/2 -translate-x-1/2 z-[110] w-full max-w-md px-4"
          >
            <div className={`flex items-center gap-3 p-4 rounded-2xl shadow-xl border ${
              notification.type === 'success' ? 'bg-emerald-50 border-emerald-100 text-emerald-800' : 'bg-red-50 border-red-100 text-red-800'
            }`}>
              {notification.type === 'success' ? <CheckCircle2 className="text-emerald-500" size={20} /> : <AlertCircle className="text-red-500" size={20} />}
              <p className="text-sm font-bold">{notification.message}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
