<?php
/**
 * Camera tag handler for Contact Form 7
 */

// Exit if accessed directly
if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class CF7_Camera_Tag {
	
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
		// Register form tag
		add_action( 'wpcf7_init', array( $this, 'register_tag' ), 10, 0 );
		
		// Register tag generator
		add_action( 'wpcf7_admin_init', array( $this, 'register_tag_generator' ), 15, 0 );
		
		// Handle mail tag replacement - simple base64 image replacement
		add_filter( 'wpcf7_mail_tag_replaced', array( $this, 'replace_mail_tag' ), 10, 4 );
		
		// Add validation for camera fields
		add_filter( 'wpcf7_validate_camera', array( $this, 'validate_camera_field' ), 10, 2 );
		add_filter( 'wpcf7_validate_camera*', array( $this, 'validate_camera_field' ), 10, 2 );
		
		// Add SWV schema validation for camera fields (CF7 5.7+)
		add_action( 'wpcf7_swv_create_schema', array( $this, 'add_camera_swv_rules' ), 10, 2 );
	}
	
	/**
	 * Register camera tag
	 */
	public function register_tag() {
		wpcf7_add_form_tag(
			array( 'camera', 'camera*' ),
			array( $this, 'tag_handler' ),
			array(
				'name-attr' => true,
				'file-uploading' => true,
			)
		);
	}
	
	/**
	 * Tag handler - renders the camera field (simplified like reference plugin)
	 */
	public function tag_handler( $tag ) {
		if ( empty( $tag->name ) ) {
			return '';
		}
		
		// Ensure $tag is a valid object
		if ( ! is_object( $tag ) ) {
			return '';
		}
		
		$validation_error = wpcf7_get_validation_error( $tag->name );
		
		$class = wpcf7_form_controls_class( $tag->type, 'wpcf7-camera' );
		
		if ( $validation_error ) {
			$class .= ' wpcf7-not-valid';
		}
		
		// Get custom button text from tag options
		// Default value
		$button_text = 'Take Snapshot';
		
		// Safely get button text with error handling
		try {
			// Check raw options array to find button_text option
			// CF7 may split unquoted values with spaces, so we need to reconstruct
			if ( isset( $tag->options ) && ! empty( $tag->options ) && is_array( $tag->options ) ) {
				$found_button_text = false;
				$button_text_parts = array();
				
				foreach ( $tag->options as $index => $option ) {
					if ( is_string( $option ) ) {
						// Check if this option starts with button_text:
						if ( strpos( $option, 'button_text:' ) === 0 ) {
							$found_button_text = true;
							// Extract value after colon
							$parts = explode( ':', $option, 2 );
							if ( isset( $parts[1] ) ) {
								$value_part = trim( $parts[1], '"\' ' );
								if ( ! empty( $value_part ) ) {
									$button_text_parts[] = $value_part;
								}
							}
						} elseif ( $found_button_text && strpos( $option, ':' ) === false ) {
							// If we found button_text and this option doesn't have a colon,
							// it might be a continuation of the value (for unquoted multi-word values)
							// Only add if it doesn't look like another option
							if ( ! preg_match( '/^[a-z_]+:/i', $option ) ) {
								$button_text_parts[] = trim( $option, '"\' ' );
							} else {
								// This looks like another option, stop collecting
								break;
							}
						}
					}
				}
				
				// Reconstruct the full button text
				if ( ! empty( $button_text_parts ) ) {
					$button_text = implode( ' ', $button_text_parts );
				}
			}
			
			// Also try CF7's get_option method as fallback
			if ( $button_text === 'Take Snapshot' && is_object( $tag ) && method_exists( $tag, 'has_option' ) && $tag->has_option( 'button_text' ) ) {
				if ( method_exists( $tag, 'get_option' ) ) {
					$button_text_option = $tag->get_option( 'button_text', '', true );
					if ( $button_text_option ) {
						if ( is_string( $button_text_option ) && strpos( $button_text_option, ':' ) !== false ) {
							$parts = explode( ':', $button_text_option, 2 );
							if ( isset( $parts[1] ) && ! empty( trim( $parts[1] ) ) ) {
								$button_text = trim( $parts[1], '"\' ' );
							}
						} elseif ( is_array( $button_text_option ) ) {
							// If it's an array, join all parts
							$text_parts = array();
							foreach ( $button_text_option as $opt ) {
								if ( is_string( $opt ) ) {
									if ( strpos( $opt, ':' ) !== false ) {
										$parts = explode( ':', $opt, 2 );
										if ( isset( $parts[1] ) ) {
											$text_parts[] = trim( $parts[1], '"\' ' );
										}
									} else {
										$text_parts[] = trim( $opt, '"\' ' );
									}
								}
							}
							if ( ! empty( $text_parts ) ) {
								$button_text = implode( ' ', $text_parts );
							}
						}
					}
				}
			}
		} catch ( Exception $e ) {
			// If anything goes wrong, use default value
			$button_text = 'Take Snapshot';
		}
		
		// Ensure we have a valid string
		if ( empty( $button_text ) || ! is_string( $button_text ) ) {
			$button_text = 'Take Snapshot';
		}
		
		$html = '<span class="wpcf7-form-control-wrap ' . esc_attr( $tag->name ) . '" data-name="' . esc_attr( $tag->name ) . '">';
		$html .= '<div class="web-cam-row">';
		
		// Camera preview area - single column layout
		$html .= '<div class="web-cam-column-first">';
		
		// 1. Camera preview at the top (switch button in PHP so it always renders)
		$html .= '<div id="my_camera_' . esc_attr( $tag->name ) . '" class="my_camera">';
		$html .= '<button type="button" class="camera-switch-btn" title="' . esc_attr( __( 'Switch camera', 'cf7-camera-extension' ) ) . '" data-field="' . esc_attr( $tag->name ) . '" aria-label="' . esc_attr( __( 'Switch between front and back camera', 'cf7-camera-extension' ) ) . '" style="position:absolute;top:8px;right:8px;z-index:999;width:40px;height:40px;padding:0;border-radius:50%;background:rgba(0,0,0,0.6);border:2px solid rgba(255,255,255,0.9);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;">';
		$html .= '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:22px;height:22px;"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>';
		$html .= '</button>';
		$html .= '</div>';
		
		// 2. Captured image preview text in the middle
		$html .= '<div id="results_' . esc_attr( $tag->name ) . '" class="camera-results-text">Your captured image will appear here...</div>';
		
		// 3. Button container - both buttons side by side at the bottom
		$html .= '<div class="camera-buttons-container">';
		$html .= '<input type="button" value="' . esc_attr( $button_text ) . '" class="takeimage" id="takeimage_' . esc_attr( $tag->name ) . '" data-field="' . esc_attr( $tag->name ) . '">';
		$html .= '<div id="photo_actions_' . esc_attr( $tag->name ) . '" style="display: none; margin-left: 10px;">';
		$html .= '<input type="button" value="Retake Photo" class="retake-photo" id="retake_' . esc_attr( $tag->name ) . '" data-field="' . esc_attr( $tag->name ) . '">';
		$html .= '</div>';
		$html .= '</div>';
		
		// Hidden input to store base64 image (like reference plugin)
		$html .= '<input type="hidden" name="' . esc_attr( $tag->name ) . '-image" class="image-tag" id="image_' . esc_attr( $tag->name ) . '">';
		
		// Hidden file input for actual file upload
		$file_input_atts = array(
			'type' => 'file',
			'name' => esc_attr( $tag->name ),
			'id' => 'file_' . esc_attr( $tag->name ),
			'accept' => 'image/*',
			'style' => 'display: none;'
		);
		
		// Add aria-required for required fields
		if ( $tag->is_required() ) {
			$file_input_atts['aria-required'] = 'true';
		}
		
		$file_input_html = '<input';
		foreach ( $file_input_atts as $attr => $value ) {
			$file_input_html .= ' ' . esc_attr( $attr ) . '="' . esc_attr( $value ) . '"';
		}
		$file_input_html .= '>';
		
		$html .= $file_input_html;
		$html .= '</div>';
		
		$html .= '</div>';
		$html .= $validation_error;
		$html .= '</span>';
		
		return $html;
	}
	
	/**
	 * Register tag generator
	 */
	public function register_tag_generator() {
		$tag_generator = WPCF7_TagGenerator::get_instance();
		$tag_generator->add(
			'camera',
			__( 'camera', 'cf7-camera-extension' ),
			array( $this, 'tag_generator' ),
			array( 'version' => '2' )
		);
	}
	
	/**
	 * Tag generator callback
	 */
	public function tag_generator( $contact_form, $options ) {
		$tgg = new WPCF7_TagGeneratorGenerator( $options['content'] );
		$formatter = new WPCF7_HTMLFormatter();
		
		$formatter->append_start_tag( 'header', array( 'class' => 'description-box' ) );
		$formatter->append_start_tag( 'h3' );
		$formatter->append_preformatted( esc_html__( 'Camera field form-tag generator', 'cf7-camera-extension' ) );
		$formatter->end_tag( 'h3' );
		$formatter->append_start_tag( 'p' );
		$formatter->append_preformatted( wp_kses_data( __( 'Generates a form-tag for a camera field that allows users to take photos using their device camera.', 'cf7-camera-extension' ) ) );
		$formatter->end_tag( 'p' );
		$formatter->end_tag( 'header' );
		
		$formatter->append_start_tag( 'div', array( 'class' => 'control-box' ) );
		$formatter->call_user_func( static function () use ( $tgg ) {
			$tgg->print( 'field_type', array(
				'with_required' => true,
				'select_options' => array(
					'camera' => __( 'Camera field', 'cf7-camera-extension' ),
				),
			) );
			
			$tgg->print( 'field_name' );
			$tgg->print( 'class_attr' );
			
			// Max file size option
			echo '<table class="form-table">';
			echo '<tbody>';
			echo '<tr>';
			echo '<th scope="row"><label for="tag-generator-panel-camera-button-text">' . esc_html__( 'Button text', 'cf7-camera-extension' ) . '</label></th>';
			echo '<td><input type="text" name="button_text" class="tg-name oneline" id="tag-generator-panel-camera-button-text" placeholder="Take Snapshot" />';
			echo '<br><small>' . esc_html__( 'Custom text for the capture button. Default: Take Snapshot', 'cf7-camera-extension' ) . '</small></td>';
			echo '</tr>';
			echo '<tr>';
			echo '<th scope="row"><label for="tag-generator-panel-camera-limit">' . esc_html__( 'File size limit', 'cf7-camera-extension' ) . '</label></th>';
			echo '<td><input type="text" name="limit" class="tg-name oneline" id="tag-generator-panel-camera-limit" placeholder="5242880" />';
			echo '<br><small>' . esc_html__( 'Maximum file size in bytes. Default: 5242880 (5MB)', 'cf7-camera-extension' ) . '</small></td>';
			echo '</tr>';
			echo '<tr>';
			echo '<th scope="row"><label for="tag-generator-panel-camera-accept">' . esc_html__( 'Accept', 'cf7-camera-extension' ) . '</label></th>';
			echo '<td><input type="text" name="accept" class="tg-name oneline" id="tag-generator-panel-camera-accept" placeholder="image/*" />';
			echo '<br><small>' . esc_html__( 'Accepted file types. Default: image/*', 'cf7-camera-extension' ) . '</small></td>';
			echo '</tr>';
			echo '</tbody>';
			echo '</table>';
		} );
		$formatter->end_tag( 'div' );
		
		$formatter->append_start_tag( 'footer', array( 'class' => 'insert-box' ) );
		$formatter->call_user_func( static function () use ( $tgg ) {
			$tgg->print( 'insert_box_content' );
			$tgg->print( 'mail_tag_tip' );
		} );
		$formatter->end_tag( 'footer' );
		
		$formatter->print();
	}
	
	/**
	 * Replace mail tag with photo URL or attachment info
	 */
	public function replace_mail_tag( $replaced, $submitted, $html, $mail_tag ) {
		// Check if submitted data contains base64 image (like reference plugin)
		if ( ! empty( $submitted ) && is_string( $submitted ) ) {
			// Check if it's a base64 data URL
			if ( strpos( $submitted, 'data:image' ) === 0 || strpos( $submitted, 'base64' ) !== false ) {
				// Return image tag (like reference plugin)
				return sprintf(
					'<img src="%s" width="" height="" />',
					esc_attr( $submitted )
				);
			}
		}
		
		// Also check posted_data for fieldname-image pattern (our hidden input)
		$tag_name = $mail_tag->field_name();
		if ( strpos( $tag_name, '-image' ) !== false ) {
			$submission = WPCF7_Submission::get_instance();
			if ( $submission ) {
				$posted_data = $submission->posted_data;
				if ( isset( $posted_data[ $tag_name ] ) && ! empty( $posted_data[ $tag_name ] ) ) {
					$image_data = $posted_data[ $tag_name ];
					if ( strpos( $image_data, 'data:image' ) === 0 || strpos( $image_data, 'base64' ) !== false ) {
						return sprintf(
							'<img src="%s" width="" height="" />',
							esc_attr( $image_data )
						);
					}
				}
			}
		}
		
		return $replaced;
	}
	
	/**
	 * Validate camera field
	 */
	public function validate_camera_field( $result, $tag ) {
		if ( empty( $tag->name ) ) {
			return $result;
		}
		
		// Check if field is required
		if ( ! $tag->is_required() ) {
			return $result;
		}
		
		// Check if file was uploaded
		$file_uploaded = false;
		
		// Check $_FILES array - this is the standard way CF7 checks for uploaded files
		if ( isset( $_FILES[ $tag->name ] ) ) {
			// Handle single file
			if ( ! empty( $_FILES[ $tag->name ]['tmp_name'] ) ) {
				if ( is_array( $_FILES[ $tag->name ]['tmp_name'] ) ) {
					// Multiple files
					$tmp_names = array_filter( $_FILES[ $tag->name ]['tmp_name'] );
					$file_uploaded = ! empty( $tmp_names );
				} else {
					// Single file
					$file_uploaded = ! empty( $_FILES[ $tag->name ]['tmp_name'] );
				}
			}
		}
		
		// Also check uploaded_files from submission (for programmatically attached files)
		if ( ! $file_uploaded ) {
			$submission = WPCF7_Submission::get_instance();
			if ( $submission ) {
				$uploaded_files = $submission->uploaded_files();
				if ( isset( $uploaded_files[ $tag->name ] ) && ! empty( $uploaded_files[ $tag->name ] ) ) {
					$file_uploaded = true;
				}
			}
		}
		
		if ( ! $file_uploaded ) {
			$result->invalidate( $tag, wpcf7_get_message( 'invalid_required' ) );
		}
		
		return $result;
	}
	
	/**
	 * Add SWV schema validation rules for camera fields (CF7 5.7+)
	 */
	public function add_camera_swv_rules( $schema, $contact_form ) {
		$tags = $contact_form->scan_form_tags( array(
			'basetype' => array( 'camera' ),
		) );
		
		foreach ( $tags as $tag ) {
			if ( $tag->is_required() ) {
				// Add required file rule
				if ( function_exists( 'wpcf7_swv_create_rule' ) ) {
					$schema->add_rule(
						wpcf7_swv_create_rule( 'requiredfile', array(
							'field' => $tag->name,
							'error' => wpcf7_get_message( 'invalid_required' ),
						) )
					);
				}
			}
		}
	}
}
