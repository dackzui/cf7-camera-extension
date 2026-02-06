<?php
/**
 * AJAX handlers for camera functionality
 */

// Exit if accessed directly
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class CF7_Camera_Ajax {
	
	/**
	 * Single instance of the class
	 */
	private static $instance = null;
	
	/**
	 * Get instance
	 */
	public static function get_instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}
	
	/**
	 * Constructor
	 */
	private function __construct() {
		// Handle photo upload via AJAX (for preview before form submission)
		add_action( 'wp_ajax_cf7_camera_upload', array( $this, 'handle_photo_upload' ) );
		add_action( 'wp_ajax_nopriv_cf7_camera_upload', array( $this, 'handle_photo_upload' ) );
	}
	
	/**
	 * Handle photo upload via AJAX
	 */
	public function handle_photo_upload() {
		// Verify nonce
		if ( ! isset( $_POST['nonce'] ) || ! wp_verify_nonce( $_POST['nonce'], 'cf7_camera_nonce' ) ) {
			wp_send_json_error( array( 'message' => __( 'Security check failed.', 'cf7-camera-extension' ) ) );
		}
		
		// Check if file was uploaded
		if ( ! isset( $_FILES['photo'] ) || $_FILES['photo']['error'] !== UPLOAD_ERR_OK ) {
			wp_send_json_error( array( 'message' => __( 'No file uploaded or upload error occurred.', 'cf7-camera-extension' ) ) );
		}
		
		$file = $_FILES['photo'];
		
		// Validate file type
		$allowed_types = array( 'image/jpeg', 'image/jpg', 'image/png', 'image/webp' );
		$file_type = wp_check_filetype( $file['name'] );
		$mime_type = $file['type'];
		
		if ( ! in_array( $mime_type, $allowed_types, true ) && ! in_array( $file_type['type'], $allowed_types, true ) ) {
			wp_send_json_error( array( 'message' => __( 'Invalid file type. Only images are allowed.', 'cf7-camera-extension' ) ) );
		}
		
		// Validate file size (default 5MB)
		$max_size = isset( $_POST['max_size'] ) ? intval( $_POST['max_size'] ) : 5 * MB_IN_BYTES;
		if ( $file['size'] > $max_size ) {
			wp_send_json_error( array( 
				'message' => sprintf( 
					__( 'File size exceeds maximum allowed size of %s.', 'cf7-camera-extension' ),
					size_format( $max_size )
				)
			) );
		}
		
		// Create temporary directory if it doesn't exist
		$upload_dir = wpcf7_upload_tmp_dir();
		if ( ! file_exists( $upload_dir ) ) {
			wp_mkdir_p( $upload_dir );
		}
		
		// Generate unique filename
		$filename = sanitize_file_name( $file['name'] );
		$filename = wp_unique_filename( $upload_dir, $filename );
		$file_path = path_join( $upload_dir, $filename );
		
		// Move uploaded file
		if ( ! move_uploaded_file( $file['tmp_name'], $file_path ) ) {
			wp_send_json_error( array( 'message' => __( 'Failed to save uploaded file.', 'cf7-camera-extension' ) ) );
		}
		
		// Set file permissions
		chmod( $file_path, 0400 );
		
		// Return success with file info
		wp_send_json_success( array(
			'filename' => $filename,
			'file_path' => $file_path,
			'file_url' => wpcf7_upload_tmp_dir() . '/' . $filename,
			'size' => $file['size'],
			'type' => $mime_type,
		) );
	}
}
