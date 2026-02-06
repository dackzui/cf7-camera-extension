<?php
/**
 * Plugin Name: Contact Form 7 Camera Extension
 * Plugin URI: https://apellanes.com.au
 * Description: Adds camera functionality to Contact Form 7, allowing users to take photos and use them in form submissions and email messages.
 * Version: 3.0.6
 * Author: Marie Apellanes
 * Author URI: https://marieapellanes.com
 * Text Domain: cf7-camera-extension
 * Domain Path: /languages
 * Requires at least: 5.0
 * Requires PHP: 7.4
 * License: GPL v2 or later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 */

// Exit if accessed directly
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// Define plugin constants
define( 'CF7_CAMERA_VERSION', '1.0.0' );
define( 'CF7_CAMERA_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'CF7_CAMERA_PLUGIN_URL', plugin_dir_url( __FILE__ ) );
define( 'CF7_CAMERA_PLUGIN_BASENAME', plugin_basename( __FILE__ ) );

/**
 * Main plugin class
 */
class CF7_Camera_Extension {
	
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
		$this->init();
	}
	
	/**
	 * Initialize plugin
	 */
	private function init() {
		// Check if Contact Form 7 is active
		add_action( 'admin_init', array( $this, 'check_cf7_dependency' ) );
		
		// Load plugin files
		require_once CF7_CAMERA_PLUGIN_DIR . 'includes/class-cf7-camera-tag.php';
		require_once CF7_CAMERA_PLUGIN_DIR . 'includes/class-cf7-camera-ajax.php';
		
		// Initialize components
		CF7_Camera_Tag::get_instance();
		CF7_Camera_Ajax::get_instance();
		
		// Enqueue scripts and styles
		// Only enqueue on pages that actually have CF7 forms with camera fields
		add_action( 'wpcf7_enqueue_scripts', array( $this, 'enqueue_cf7_scripts' ) );
		add_action( 'wpcf7_enqueue_styles', array( $this, 'enqueue_cf7_styles' ) );
	}
	
	/**
	 * Check if Contact Form 7 is active
	 */
	public function check_cf7_dependency() {
		if ( ! class_exists( 'WPCF7_ContactForm' ) ) {
			add_action( 'admin_notices', array( $this, 'cf7_missing_notice' ) );
		}
	}
	
	/**
	 * Admin notice for missing CF7
	 */
	public function cf7_missing_notice() {
		?>
		<div class="notice notice-error">
			<p><?php esc_html_e( 'Contact Form 7 Camera Extension requires Contact Form 7 to be installed and active.', 'cf7-camera-extension' ); ?></p>
		</div>
		<?php
	}
	
	/**
	 * Enqueue CF7 scripts - load script and let JavaScript handle conditional logic
	 */
	public function enqueue_cf7_scripts() {
		// Only enqueue if CF7 is actually loading scripts
		if ( ! wp_script_is( 'contact-form-7', 'enqueued' ) && ! wp_script_is( 'contact-form-7', 'registered' ) ) {
			return;
		}
		
		// Load the script - JavaScript will check for camera fields and exit early if none exist
		// This is more reliable than PHP checks which might miss dynamically loaded forms
		wp_enqueue_script(
			'cf7-camera-extension',
			CF7_CAMERA_PLUGIN_URL . 'assets/js/cf7-camera.js',
			array( 'jquery' ),
			CF7_CAMERA_VERSION,
			true
		);
		
		// Add script loaded verification
		add_action( 'wp_footer', function() {
			if ( wp_script_is( 'cf7-camera-extension', 'enqueued' ) ) {
				echo '<script>console.log("CF7 Camera Extension script loaded");</script>';
			}
		}, 999 );
		
		wp_localize_script(
			'cf7-camera-extension',
			'cf7Camera',
			array(
				'ajaxUrl' => admin_url( 'admin-ajax.php' ),
				'nonce' => wp_create_nonce( 'cf7_camera_nonce' ),
				'strings' => array(
					'cameraNotSupported' => __( 'Camera is not supported on this device.', 'cf7-camera-extension' ),
					'cameraPermissionDenied' => __( 'Camera permission was denied.', 'cf7-camera-extension' ),
					'cameraError' => __( 'An error occurred accessing the camera.', 'cf7-camera-extension' ),
					'takePhoto' => __( 'Take Photo', 'cf7-camera-extension' ),
					'retakePhoto' => __( 'Retake', 'cf7-camera-extension' ),
					'usePhoto' => __( 'Use Photo', 'cf7-camera-extension' ),
					'uploading' => __( 'Uploading...', 'cf7-camera-extension' ),
					'uploadFailed' => __( 'Upload failed. Please try again.', 'cf7-camera-extension' ),
				),
			)
		);
	}
	
	/**
	 * Enqueue CF7 styles
	 */
	public function enqueue_cf7_styles() {
		wp_enqueue_style(
			'cf7-camera-extension',
			CF7_CAMERA_PLUGIN_URL . 'assets/css/cf7-camera.css',
			array(),
			CF7_CAMERA_VERSION
		);
	}
}

/**
 * Initialize plugin
 */
function cf7_camera_extension_init() {
	return CF7_Camera_Extension::get_instance();
}

// Initialize on plugins loaded
add_action( 'plugins_loaded', 'cf7_camera_extension_init' );
