import os
import tempfile
from flask import Blueprint, request, jsonify
from werkzeug.utils import secure_filename
from app import SessionLocal
from app.models.models import User, Media, Analysis, Alert
from app.detection.yolo_service import YOLOPPEDetectionService, ModelUnavailableError

api_bp = Blueprint('api', __name__)
yolo_service = YOLOPPEDetectionService()

ALLOWED_VIDEO_EXTENSIONS = {'.mp4', '.avi', '.mov', '.mkv', '.webm'}
ALLOWED_IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.bmp'}


@api_bp.route('/health', methods=['GET'])
def health_check():
    return jsonify({
        'status': 'ok',
        'model_loaded': yolo_service.model_loaded,
        'model_path': yolo_service.model_path,
        'load_error': yolo_service.load_error,
        'supported_ppe_categories': sorted(yolo_service.supported_ppe_categories),
        'model_classes': yolo_service.class_map,
    })


@api_bp.route('/auth/login', methods=['POST'])
def login():
    data = request.get_json() or {}
    email = data.get('email')
    password = data.get('password')
    session = SessionLocal()
    try:
        user = session.query(User).filter_by(email=email).first()
        if not user or user.password_hash != password:
            return jsonify({'error': 'Invalid email or password'}), 401

        return jsonify({
            'token': f'token-{user.id}',
            'user': {
                'id': user.id,
                'email': user.email,
                'name': user.name,
                'role': user.role,
            },
        })
    finally:
        session.close()


@api_bp.route('/dashboard/summary', methods=['GET'])
def get_summary():
    session = SessionLocal()
    try:
        total_images = session.query(Media).filter_by(media_type='image').count()
        total_videos = session.query(Media).filter_by(media_type='video').count()
        analyses = session.query(Analysis).all()

        total_persons = sum(a.total_persons for a in analyses)
        total_violations = sum(a.confirmed_violations for a in analyses)
        unverified = sum(a.unverified_checks for a in analyses)
        avg_safety = sum(a.safety_score for a in analyses) / len(analyses) if analyses else 100.0
        avg_risk = sum(a.risk_score for a in analyses) / len(analyses) if analyses else 0.0

        recent_alerts = session.query(Alert).order_by(Alert.created_at.desc()).limit(5).all()
        recent_alerts_data = [{
            'id': al.id,
            'message': al.message,
            'severity': al.severity,
            'site_name': al.site_name,
            'ppe_item': al.ppe_item,
            'created_at': al.created_at,
        } for al in recent_alerts]

        return jsonify({
            'kpis': {
                'totalImagesAnalyzed': total_images,
                'totalVideosAnalyzed': total_videos,
                'totalWorkersDetected': total_persons,
                'totalPPEDetections': total_persons * 5,
                'confirmedViolations': total_violations,
                'unverifiedChecks': unverified,
                'overallSafetyScore': round(avg_safety, 1),
                'overallRiskScore': round(avg_risk, 1),
                'highRiskIncidents': len([a for a in analyses if a.risk_level in ['High', 'Critical']]),
                'analysesCompletedToday': len(analyses),
            },
            'recentAlerts': recent_alerts_data,
        })
    finally:
        session.close()


@api_bp.route('/detect', methods=['POST'])
def detect_ppe():
    data = request.get_json() or {}
    media_path = data.get('media_path')
    conf_threshold = float(data.get('conf_threshold', 0.50))
    required_ppe = data.get('required_ppe', ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles'])

    if not media_path or not os.path.exists(media_path):
        return jsonify({'error': 'Valid media_path is required'}), 400

    ext = os.path.splitext(media_path)[1].lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        return jsonify({'error': f'Unsupported image extension: {ext}'}), 400

    try:
        workers = yolo_service.run_inference_image(
            image_path=media_path,
            conf_threshold=conf_threshold,
            required_ppe=required_ppe,
        )
        return jsonify({
            'success': True,
            'workers': workers,
            'model_loaded': yolo_service.model_loaded,
            'model_name': f'YOLOv8 ({os.path.basename(yolo_service.model_path)})',
            'supported_classes': sorted(yolo_service.supported_ppe_categories),
        })
    except ModelUnavailableError as exc:
        return jsonify({'error': str(exc), 'model_loaded': False}), 503
    except ValueError as exc:
        return jsonify({'error': str(exc)}), 422
    except Exception as exc:
        return jsonify({'error': f'Image inference failed: {exc}'}), 500


@api_bp.route('/video/detect', methods=['POST'])
def detect_video_ppe():
    temp_upload_path = None
    try:
        if request.content_type and 'multipart/form-data' in request.content_type:
            upload_file = request.files.get('video') or request.files.get('mediaFile')
            if not upload_file or not upload_file.filename:
                return jsonify({'error': 'No video file provided in multipart upload'}), 400

            ext = os.path.splitext(upload_file.filename)[1].lower()
            if ext not in ALLOWED_VIDEO_EXTENSIONS:
                return jsonify({'error': f'Unsupported video format {ext}. Allowed: MP4, AVI, MOV, MKV, WEBM'}), 400

            safe_name = secure_filename(upload_file.filename)
            fd, temp_upload_path = tempfile.mkstemp(suffix=ext, prefix=f"sg_{safe_name}_")
            os.close(fd)
            upload_file.save(temp_upload_path)
            video_path = temp_upload_path

            conf_threshold = float(request.form.get('conf_threshold', 0.50))
            sampling_rate = float(request.form.get('sampling_rate', 1.0))
            raw_ppe = request.form.get('required_ppe', 'helmet,vest,gloves,safety_shoes,goggles')
            required_ppe = [s.strip() for s in raw_ppe.split(',') if s.strip()]
            output_annotated_path = request.form.get('output_annotated_path')
            frames_output_dir = request.form.get('frames_output_dir')
        else:
            data = request.get_json() or {}
            video_path = data.get('video_path')
            conf_threshold = float(data.get('conf_threshold', 0.50))
            sampling_rate = float(data.get('sampling_rate', 1.0))
            required_ppe = data.get('required_ppe', ['helmet', 'vest', 'gloves', 'safety_shoes', 'goggles'])
            output_annotated_path = data.get('output_annotated_path')
            frames_output_dir = data.get('frames_output_dir')

            if not video_path or not os.path.exists(video_path):
                return jsonify({'error': 'Valid video_path is required'}), 400

            ext = os.path.splitext(video_path)[1].lower()
            if ext not in ALLOWED_VIDEO_EXTENSIONS:
                return jsonify({'error': f'Unsupported video format {ext}. Allowed: MP4, AVI, MOV, MKV, WEBM'}), 400

        result = yolo_service.run_inference_video(
            video_path=video_path,
            conf_threshold=conf_threshold,
            sampling_rate=sampling_rate,
            required_ppe=required_ppe,
            output_annotated_path=output_annotated_path,
            frames_output_dir=frames_output_dir,
        )
        return jsonify({'success': True, **result})
    except ModelUnavailableError as exc:
        return jsonify({'error': str(exc), 'model_loaded': False}), 503
    except ValueError as exc:
        return jsonify({'error': str(exc)}), 422
    except Exception as exc:
        return jsonify({'error': f'Video inference failed: {exc}'}), 500
    finally:
        if temp_upload_path and os.path.exists(temp_upload_path):
            try:
                os.remove(temp_upload_path)
            except OSError:
                pass
