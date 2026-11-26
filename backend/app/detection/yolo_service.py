import os
import shutil
import subprocess
import time
import cv2
import numpy as np


class ModelUnavailableError(RuntimeError):
    """Raised when the trained YOLOv8 model weights or runtime are unavailable."""


class YOLOPPEDetectionService:
    """
    Production YOLOv8 PPE detection service using OpenCV for image/video frame
    extraction, spatial person-PPE association, IoU cross-frame worker tracking,
    and strict error propagation (never invents synthetic detections).
    """

    POSITIVE_SYNONYMS = {
        'helmet': {'helmet', 'hardhat', 'hard_hat', 'safety_helmet', 'safety helmet', 'hard hat'},
        'vest': {'vest', 'safety_vest', 'safety vest', 'high_vis_vest', 'high-vis vest', 'reflective vest'},
        'gloves': {'gloves', 'glove', 'safety_gloves', 'safety gloves', 'work gloves'},
        'safety_shoes': {'safety_shoes', 'safety shoes', 'shoes', 'boots', 'safety_boots', 'safety boots', 'footwear'},
        'goggles': {'goggles', 'safety_goggles', 'safety goggles', 'glasses', 'safety_glasses', 'safety glasses', 'eyewear'},
        'mask': {'mask', 'face_mask', 'face mask', 'respirator'},
    }

    NEGATIVE_SYNONYMS = {
        'helmet': {'no-helmet', 'no helmet', 'no_helmet', 'no-hardhat', 'no hardhat', 'no_hardhat', 'without helmet'},
        'vest': {'no-vest', 'no vest', 'no_vest', 'no-safety vest', 'no safety vest', 'no_safety_vest', 'without vest'},
        'gloves': {'no-gloves', 'no gloves', 'no_gloves', 'no-glove', 'bare_hands', 'bare hands'},
        'safety_shoes': {'no-shoes', 'no shoes', 'no_shoes', 'no-boots', 'no boots', 'no_safety_shoes', 'no safety shoes'},
        'goggles': {'no-goggles', 'no goggles', 'no_goggles', 'no-glasses', 'no safety glasses', 'no_safety_glasses'},
        'mask': {'no-mask', 'no mask', 'no_mask'},
    }

    PERSON_SYNONYMS = {'person', 'worker', 'human', 'people'}

    PPE_LABELS = {
        'helmet': 'Helmet',
        'vest': 'Safety Vest',
        'gloves': 'Gloves',
        'safety_shoes': 'Safety Shoes',
        'goggles': 'Goggles',
        'mask': 'Face Mask',
    }

    def __init__(self, model_path=None):
        self.model_path = model_path or os.getenv('PPE_MODEL_PATH', 'models/best.pt')
        self.model = None
        self.model_loaded = False
        self.load_error = None
        self.supported_ppe_categories = set()
        self.class_map = {}
        self._try_load_model()

    def _try_load_model(self):
        try:
            from ultralytics import YOLO
            if os.path.exists(self.model_path):
                self.model = YOLO(self.model_path)
                self.model_loaded = True
                self.load_error = None
                self._inspect_model_classes()
                print(f"[YOLOv8 Service] Loaded weights from {self.model_path}. Supported PPE: {sorted(self.supported_ppe_categories)}")
            else:
                self.model_loaded = False
                self.load_error = f"Trained YOLOv8 weights not found at '{self.model_path}'."
                print(f"[YOLOv8 Service] {self.load_error}")
        except ImportError as exc:
            self.model_loaded = False
            self.load_error = f"ultralytics package is not installed: {exc}"
            print(f"[YOLOv8 Service] {self.load_error}")
        except Exception as exc:
            self.model_loaded = False
            self.load_error = f"Failed to load YOLOv8 model '{self.model_path}': {exc}"
            print(f"[YOLOv8 Service] {self.load_error}")

    def _inspect_model_classes(self):
        self.class_map = {}
        self.supported_ppe_categories = set()
        if not self.model or not hasattr(self.model, 'names'):
            return
        names = self.model.names
        items = names.items() if isinstance(names, dict) else enumerate(names)
        for cls_id, raw_name in items:
            norm = str(raw_name).strip().lower()
            self.class_map[int(cls_id)] = norm
            for cat, syns in self.POSITIVE_SYNONYMS.items():
                if norm in syns:
                    self.supported_ppe_categories.add(cat)
            for cat, syns in self.NEGATIVE_SYNONYMS.items():
                if norm in syns:
                    self.supported_ppe_categories.add(cat)

    def _ensure_model_ready(self):
        if not self.model_loaded or self.model is None:
            raise ModelUnavailableError(
                self.load_error or "YOLOv8 PPE model is not loaded. Provide valid PPE_MODEL_PATH weights."
            )

    @staticmethod
    def _compute_iou(box_a, box_b):
        ax1, ay1 = box_a['x'], box_a['y']
        ax2, ay2 = ax1 + box_a['width'], ay1 + box_a['height']
        bx1, by1 = box_b['x'], box_b['y']
        bx2, by2 = bx1 + box_b['width'], by1 + box_b['height']

        inter_x1 = max(ax1, bx1)
        inter_y1 = max(ay1, by1)
        inter_x2 = min(ax2, bx2)
        inter_y2 = min(ay2, by2)
        if inter_x2 <= inter_x1 or inter_y2 <= inter_y1:
            return 0.0
        inter_area = (inter_x2 - inter_x1) * (inter_y2 - inter_y1)
        area_a = max(1.0, box_a['width'] * box_a['height'])
        area_b = max(1.0, box_b['width'] * box_b['height'])
        return inter_area / (area_a + area_b - inter_area)

    @staticmethod
    def _center_inside_person(item_box, person_box, pad_ratio=0.12):
        cx = item_box['x'] + item_box['width'] / 2.0
        cy = item_box['y'] + item_box['height'] / 2.0
        pad_x = person_box['width'] * pad_ratio
        pad_y = person_box['height'] * pad_ratio
        return (
            (person_box['x'] - pad_x) <= cx <= (person_box['x'] + person_box['width'] + pad_x)
            and (person_box['y'] - pad_y) <= cy <= (person_box['y'] + person_box['height'] + pad_y)
        )

    def _extract_frame_detections(self, frame_img, frame_number, timestamp_sec, conf_threshold, required_ppe):
        results = self.model.predict(frame_img, conf=conf_threshold, verbose=False)
        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return []

        persons = []
        ppe_items = []

        for i in range(len(boxes)):
            cls_id = int(boxes.cls[i].item())
            conf = float(boxes.conf[i].item())
            xyxy = boxes.xyxy[i].cpu().numpy()
            x1, y1, x2, y2 = float(xyxy[0]), float(xyxy[1]), float(xyxy[2]), float(xyxy[3])
            box = {'x': x1, 'y': y1, 'width': max(1.0, x2 - x1), 'height': max(1.0, y2 - y1)}
            cls_name = self.class_map.get(cls_id, str(cls_id).lower())

            if cls_name in self.PERSON_SYNONYMS:
                persons.append({'bbox': box, 'confidence': conf})
            else:
                ppe_items.append({'cls_name': cls_name, 'bbox': box, 'confidence': conf})

        # If the trained model only outputs PPE boxes (without explicit 'person' class),
        # group spatial detections cleanly rather than fabricating fake workers.
        if not persons and not ppe_items:
            return []

        if not persons and ppe_items:
            # Create one worker cluster bounding union of detected PPE items when model omits 'person' class
            min_x = min(it['bbox']['x'] for it in ppe_items)
            min_y = min(it['bbox']['y'] for it in ppe_items)
            max_x = max(it['bbox']['x'] + it['bbox']['width'] for it in ppe_items)
            max_y = max(it['bbox']['y'] + it['bbox']['height'] for it in ppe_items)
            persons.append({
                'bbox': {
                    'x': max(0.0, min_x - 20.0),
                    'y': max(0.0, min_y - 20.0),
                    'width': max(40.0, (max_x - min_x) + 40.0),
                    'height': max(80.0, (max_y - min_y) + 40.0),
                },
                'confidence': max(it['confidence'] for it in ppe_items),
            })

        workers = []
        for idx, person in enumerate(persons):
            p_box = person['bbox']
            ppe_checks = {}
            has_violation = False
            has_unverified = False

            for cat in required_ppe:
                readable = self.PPE_LABELS.get(cat, cat.replace('_', ' ').title())
                if cat not in self.supported_ppe_categories:
                    ppe_checks[cat] = {
                        'detected': False,
                        'status': 'unsupported',
                        'confidence': 0.0,
                        'label': f"{readable} (Unsupported by trained model)",
                    }
                    continue

                pos_syns = self.POSITIVE_SYNONYMS.get(cat, set())
                neg_syns = self.NEGATIVE_SYNONYMS.get(cat, set())

                best_pos = None
                best_neg = None
                for it in ppe_items:
                    if not self._center_inside_person(it['bbox'], p_box):
                        continue
                    if it['cls_name'] in pos_syns:
                        if best_pos is None or it['confidence'] > best_pos['confidence']:
                            best_pos = it
                    elif it['cls_name'] in neg_syns:
                        if best_neg is None or it['confidence'] > best_neg['confidence']:
                            best_neg = it

                if best_neg and (best_pos is None or best_neg['confidence'] >= best_pos['confidence']):
                    has_violation = True
                    ppe_checks[cat] = {
                        'detected': False,
                        'status': 'violation',
                        'confidence': round(best_neg['confidence'], 3),
                        'label': f"No {readable}",
                    }
                elif best_pos:
                    ppe_checks[cat] = {
                        'detected': True,
                        'status': 'compliant',
                        'confidence': round(best_pos['confidence'], 3),
                        'label': f"{readable}",
                    }
                else:
                    # Neither positive nor negative box detected in person's region
                    has_unverified = True
                    ppe_checks[cat] = {
                        'detected': False,
                        'status': 'unverified',
                        'confidence': 0.0,
                        'label': f"Unable to verify {readable}",
                    }

            if has_violation:
                compliance_status = 'Violation detected'
            elif has_unverified and all(v['status'] != 'compliant' for v in ppe_checks.values()):
                compliance_status = 'Unable to verify'
            else:
                compliance_status = 'Compliant'

            workers.append({
                'id': f'det-f{frame_number}-w{idx + 1}',
                'trackId': f'TRK-{idx + 1:02d}',
                'frameNumber': int(frame_number),
                'timestampSec': round(float(timestamp_sec), 2),
                'bbox': {
                    'x': round(p_box['x'], 1),
                    'y': round(p_box['y'], 1),
                    'width': round(p_box['width'], 1),
                    'height': round(p_box['height'], 1),
                },
                'confidence': round(person['confidence'], 3),
                'complianceStatus': compliance_status,
                'ppeChecks': ppe_checks,
            })

        return workers

    @staticmethod
    def _draw_detections_on_frame(frame_img, workers, timestamp_sec):
        annotated = frame_img.copy()
        h, w = annotated.shape[:2]

        # Top-left HUD stamp
        cv2.rectangle(annotated, (12, 12), (min(w - 12, 420), 48), (15, 23, 42), -1)
        cv2.putText(
            annotated,
            f"SafeGuard.AI YOLOv8 | t={timestamp_sec:.1f}s | Workers={len(workers)}",
            (22, 35),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (248, 250, 252),
            2,
            cv2.LINE_AA,
        )

        for wk in workers:
            box = wk['bbox']
            x1 = max(0, int(box['x']))
            y1 = max(0, int(box['y']))
            x2 = min(w - 1, int(box['x'] + box['width']))
            y2 = min(h - 1, int(box['y'] + box['height']))

            status = wk['complianceStatus']
            if status == 'Violation detected':
                color = (68, 68, 239)   # BGR Red
                tag = 'VIOLATION'
            elif status == 'Compliant':
                color = (129, 185, 16)  # BGR Emerald
                tag = 'COMPLIANT'
            else:
                color = (11, 158, 245)  # BGR Amber
                tag = 'UNVERIFIED'

            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3)

            viols = [
                chk['label']
                for chk in wk['ppeChecks'].values()
                if chk['status'] == 'violation'
            ]
            label_text = f"{wk['trackId']} {tag}"
            if viols:
                label_text += f": {', '.join(viols[:2])}"

            text_y = max(24, y1 - 8)
            (tw, th), _ = cv2.getTextSize(label_text, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 2)
            cv2.rectangle(annotated, (x1, max(0, text_y - th - 8)), (min(w - 1, x1 + tw + 10), text_y + 4), color, -1)
            cv2.putText(
                annotated,
                label_text,
                (x1 + 5, text_y - 2),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.5,
                (255, 255, 255),
                1,
                cv2.LINE_AA,
            )

        return annotated

    def run_inference_image(self, image_path, conf_threshold=0.50, required_ppe=None):
        self._ensure_model_ready()
        required_ppe = required_ppe or ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles']

        img = cv2.imread(image_path)
        if img is None:
            raise ValueError(f"Could not read image file at {image_path}")

        return self._extract_frame_detections(img, frame_number=1, timestamp_sec=0.0, conf_threshold=conf_threshold, required_ppe=required_ppe)

    def run_inference_video(
        self,
        video_path,
        conf_threshold=0.50,
        sampling_rate=1.0,
        required_ppe=None,
        output_annotated_path=None,
        frames_output_dir=None,
        max_sampled_frames=60,
    ):
        self._ensure_model_ready()
        required_ppe = required_ppe or ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles']
        sampling_rate = max(0.25, float(sampling_rate or 1.0))

        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            raise ValueError(f"OpenCV could not open video file at {video_path}")

        try:
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
            if fps <= 0.0 or np.isnan(fps):
                fps = 25.0
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1280)
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 720)
            duration_sec = round(total_frames / fps, 2) if total_frames > 0 else 0.0

            frame_step = max(1, int(round(fps / sampling_rate)))
            if total_frames > 0 and (total_frames / frame_step) > max_sampled_frames:
                frame_step = max(1, int(np.ceil(total_frames / max_sampled_frames)))

            if frames_output_dir:
                os.makedirs(frames_output_dir, exist_ok=True)

            raw_writer = None
            temp_mp4_path = None
            if output_annotated_path:
                os.makedirs(os.path.dirname(output_annotated_path), exist_ok=True)
                temp_mp4_path = output_annotated_path + '.raw.mp4'
                fourcc = cv2.VideoWriter_fourcc(*'mp4v')
                writer_fps = max(1.0, min(15.0, sampling_rate))
                raw_writer = cv2.VideoWriter(temp_mp4_path, fourcc, writer_fps, (width, height))

            active_tracks = {}  # track_id -> {'bbox': dict, 'last_frame': int}
            next_track_num = 1
            unique_tracks_seen = set()

            frame_summaries = []
            all_detections = []
            timestamped_violations = []
            category_totals = {
                cat: {
                    'compliant': 0,
                    'violations': 0,
                    'unverified': 0,
                    'unsupported': 0,
                    'supported': cat in self.supported_ppe_categories,
                }
                for cat in required_ppe
            }

            frame_idx = 0
            sampled_count = 0
            t_start = time.time()

            while True:
                ret, frame = cap.read()
                if not ret:
                    break

                if frame_idx % frame_step == 0:
                    sampled_count += 1
                    timestamp_sec = round(frame_idx / fps, 2)
                    workers = self._extract_frame_detections(
                        frame,
                        frame_number=frame_idx + 1,
                        timestamp_sec=timestamp_sec,
                        conf_threshold=conf_threshold,
                        required_ppe=required_ppe,
                    )

                    # IoU multi-frame worker tracking
                    used_tracks = set()
                    for wk in workers:
                        best_tid = None
                        best_iou = 0.28
                        for tid, tdata in active_tracks.items():
                            if tid in used_tracks:
                                continue
                            iou = self._compute_iou(wk['bbox'], tdata['bbox'])
                            if iou > best_iou:
                                best_iou = iou
                                best_tid = tid
                        if best_tid is None:
                            best_tid = f"TRK-{next_track_num:02d}"
                            next_track_num += 1
                        wk['trackId'] = best_tid
                        used_tracks.add(best_tid)
                        active_tracks[best_tid] = {'bbox': wk['bbox'], 'last_frame': frame_idx + 1}
                        unique_tracks_seen.add(best_tid)

                        for cat, chk in wk['ppeChecks'].items():
                            if cat in category_totals:
                                if chk['status'] == 'compliant':
                                    category_totals[cat]['compliant'] += 1
                                elif chk['status'] == 'violation':
                                    category_totals[cat]['violations'] += 1
                                    timestamped_violations.append({
                                        'frameNumber': frame_idx + 1,
                                        'timestampSec': timestamp_sec,
                                        'trackId': best_tid,
                                        'ppeItem': cat,
                                        'label': chk['label'],
                                        'confidence': chk['confidence'],
                                    })
                                elif chk['status'] == 'unsupported':
                                    category_totals[cat]['unsupported'] += 1
                                else:
                                    category_totals[cat]['unverified'] += 1

                    annotated_frame = self._draw_detections_on_frame(frame, workers, timestamp_sec)
                    frame_rel_path = None
                    if frames_output_dir:
                        fname = f"frame_{sampled_count:04d}.jpg"
                        fpath = os.path.join(frames_output_dir, fname)
                        cv2.imwrite(fpath, annotated_frame, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
                        frame_rel_path = fname

                    if raw_writer is not None:
                        raw_writer.write(annotated_frame)

                    compliant_in_frame = sum(1 for w in workers if w['complianceStatus'] == 'Compliant')
                    violations_in_frame = sum(1 for w in workers if w['complianceStatus'] == 'Violation detected')

                    frame_summaries.append({
                        'frameNumber': frame_idx + 1,
                        'sampledIndex': sampled_count,
                        'timestampSec': timestamp_sec,
                        'frameFilename': frame_rel_path,
                        'workersCount': len(workers),
                        'compliantCount': compliant_in_frame,
                        'violationsCount': violations_in_frame,
                        'detections': workers,
                    })
                    all_detections.extend(workers)

                frame_idx += 1

            if duration_sec <= 0 and frame_idx > 0:
                duration_sec = round(frame_idx / fps, 2)
                total_frames = frame_idx

            if raw_writer is not None:
                raw_writer.release()

            # Re-encode to browser-compatible H.264 MP4 if ffmpeg is available
            if output_annotated_path and temp_mp4_path and os.path.exists(temp_mp4_path):
                ffmpeg_bin = shutil.which('ffmpeg')
                if ffmpeg_bin:
                    try:
                        subprocess.run(
                            [
                                ffmpeg_bin, '-y', '-i', temp_mp4_path,
                                '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
                                '-movflags', '+faststart', output_annotated_path,
                            ],
                            check=True,
                            stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL,
                            timeout=120,
                        )
                        os.remove(temp_mp4_path)
                    except Exception:
                        os.replace(temp_mp4_path, output_annotated_path)
                else:
                    os.replace(temp_mp4_path, output_annotated_path)

            if sampled_count == 0:
                raise ValueError("Video contained zero decodable frames.")

            return {
                'durationSec': duration_sec,
                'fps': round(fps, 2),
                'width': width,
                'height': height,
                'totalFrames': total_frames,
                'framesAnalyzed': sampled_count,
                'samplingRate': sampling_rate,
                'uniqueWorkers': len(unique_tracks_seen),
                'totalObservations': len(all_detections),
                'processingMs': int((time.time() - t_start) * 1000),
                'supportedClasses': sorted(self.supported_ppe_categories),
                'categoryStats': category_totals,
                'timestampedViolations': timestamped_violations,
                'frames': frame_summaries,
                'detections': all_detections,
                'modelName': f"YOLOv8 ({os.path.basename(self.model_path)})",
            }
        finally:
            cap.release()
