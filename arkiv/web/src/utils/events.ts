type Listener<T> = (payload: T) => void;

/** 轻量事件总线（类型安全）：用于跨模块通知，如上传完成后刷新文件列表（T5-5） */
export class EventBus<Events extends object> {
  private listeners = new Map<keyof Events, Set<Listener<never>>>();

  on<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<never>);
    return () => {
      set.delete(listener as Listener<never>);
    };
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of [...set]) {
      try {
        (listener as Listener<Events[K]>)(payload);
      } catch (error) {
        console.error('[EventBus] listener error:', error);
      }
    }
  }
}

/** 上传合并校验通过后的文件信息（与 POST /api/uploads/:taskId/complete 返回一致） */
export interface UploadedFileInfo {
  id: number;
  displayName: string;
  ext: string;
  category: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface FileEvents {
  /** 合并校验通过、文件已入库（T5-5：文件列表监听此事件刷新） */
  'file-uploaded': UploadedFileInfo;
}

export const fileEvents = new EventBus<FileEvents>();
