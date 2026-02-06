/**
 * Contact Form 7 Camera Extension - JavaScript
 * 
 * CRITICAL: This script must NEVER interfere with CF7's normal operation.
 * It only activates when camera fields are present and is completely passive otherwise.
 */

(function($) {
	'use strict';
	
	console.log('CF7 Camera Extension: Script loaded');
	
	// Don't proceed if jQuery is not available
	if (typeof $ === 'undefined') {
		console.error('CF7 Camera Extension: jQuery is not available');
		return; // Silent fail - don't break anything
	}
	
	console.log('CF7 Camera Extension: jQuery is available');
	
	// CRITICAL: Check if camera fields exist BEFORE defining anything
	// If no camera fields, exit immediately without touching CF7
	// We need to wait for DOM to check, so we'll do this in ready handler
	// But we'll wrap everything to ensure it's safe
	
	// Wrap everything in try-catch to prevent any errors from breaking CF7
	try {
	
	var CF7Camera = {
		stream: null,
		video: null,
		canvas: null,
		ctx: null,
		capturedImages: {}, // Store captured images per field name
		currentField: null,
		facingModes: {}, // Store facing mode per field: 'user' (front) or 'environment' (back)
		
		/**
		 * Initialize camera functionality
		 */
		init: function() {
			console.log('CF7 Camera Extension: init() called');
			// Check if camera fields exist (using new HTML structure)
			var hasCameraFields = $('.web-cam-row').length > 0 || $('.my_camera').length > 0;
			console.log('CF7 Camera Extension: Camera fields found:', hasCameraFields);
			
			if (!hasCameraFields) {
				console.log('CF7 Camera Extension: No camera fields found, exiting');
				return; // No camera fields - exit immediately
			}
			
			// Initialize cleanup on form events
			$(document).on('wpcf7mailsent wpcf7invalid wpcf7spam wpcf7mailfailed', function() {
				CF7Camera.cleanup();
			});
			
			// Check if camera API is supported
			var hasMediaDevices = typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
			console.log('CF7 Camera Extension: MediaDevices API available:', hasMediaDevices);
			console.log('CF7 Camera Extension: Protocol:', location.protocol);
			console.log('CF7 Camera Extension: Hostname:', location.hostname);
			
			if (!hasMediaDevices) {
				console.warn('CF7 Camera Extension: Camera API not supported. Requires HTTPS or localhost.');
				console.warn('CF7 Camera Extension: Current protocol:', location.protocol);
				return;
			}
			
			// Initialize each camera field
			$('.takeimage').each(function() {
				try {
					var fieldName = $(this).data('field') || $(this).attr('id').replace('takeimage_', '');
					if (fieldName) {
						CF7Camera.initField(fieldName);
					}
				} catch (err) {
					console.error('Error initializing camera field:', err);
				}
			});
			
			// Re-initialize on AJAX form submissions
			$(document).on('DOMNodeInserted', function(e) {
				if ($(e.target).find('.takeimage').length) {
					$(e.target).find('.takeimage').each(function() {
						var fieldName = $(this).data('field') || $(this).attr('id').replace('takeimage_', '');
						if (fieldName && !$(this).data('initialized')) {
							try {
								CF7Camera.initField(fieldName);
								$(this).data('initialized', true);
							} catch (err) {
								console.error('Error initializing camera field:', err);
							}
						}
					});
				}
			});
			
			// Register beforesubmit handler
			CF7Camera.registerBeforesubmitHandler();
		},
		
		/**
		 * Register the beforesubmit handler - ensure base64 is set in hidden input
		 */
		registerBeforesubmitHandler: function() {
			// Use CF7's beforesubmit hook as backup to ensure file is attached automatically
			$(document).on('wpcf7beforesubmit', function(e) {
				try {
					var $form = $(e.target).closest('form');
					if (!$form || !$form.length) {
						return;
					}
					
					// Check if this is a multi-step form navigation (not final submission)
					// Check the clicked button (if available)
					var $clickedButton = $(document.activeElement);
					if (!$clickedButton.is('input[type="submit"], button[type="submit"]')) {
						$clickedButton = $form.find('input[type="submit"]:focus, button[type="submit"]:focus');
					}
					
					// Also check all submit buttons for navigation indicators
					var $allSubmitButtons = $form.find('input[type="submit"], button[type="submit"]');
					var isStepNavigation = false;
					
					// Check clicked button and all submit buttons
					var buttonsToCheck = $clickedButton.length ? $clickedButton.add($allSubmitButtons) : $allSubmitButtons;
					
					buttonsToCheck.each(function() {
						if (isStepNavigation) return false; // Break loop
						
						var $btn = $(this);
						var buttonValue = ($btn.val() || $btn.text() || '').toLowerCase();
						var buttonClass = ($btn.attr('class') || '').toLowerCase();
						var buttonId = ($btn.attr('id') || '').toLowerCase();
						var buttonData = $btn.data();
						
						// Check if button indicates step navigation
						if (
							buttonValue.indexOf('next') !== -1 ||
							buttonValue.indexOf('continue') !== -1 ||
							buttonValue.indexOf('step') !== -1 ||
							buttonClass.indexOf('step') !== -1 ||
							buttonClass.indexOf('next') !== -1 ||
							buttonClass.indexOf('prev') !== -1 ||
							buttonClass.indexOf('back') !== -1 ||
							buttonId.indexOf('next') !== -1 ||
							buttonId.indexOf('step') !== -1 ||
							buttonData.step !== undefined ||
							buttonData.action === 'next' ||
							buttonData.action === 'prev' ||
							buttonData.action === 'back'
						) {
							isStepNavigation = true;
							return false; // Break loop
						}
					});
					
					// Also check form for multi-step indicators
					if (!isStepNavigation) {
						isStepNavigation = 
							$form.hasClass('multi-step') ||
							$form.hasClass('wpcf7-multistep') ||
							$form.find('[data-step], .wpcf7-step, .step-indicator, .step-next, .step-prev, .step-back').length > 0 ||
							$form.find('input[name*="step"], input[name*="current_step"], input[name*="form_step"]').length > 0;
					}
					
					// If this is step navigation, only attach files but don't validate
					if (isStepNavigation) {
						console.log('CF7 Camera Extension: Step navigation detected, skipping validation');
						// Still try to attach files if available
						$form.find('.takeimage').each(function() {
							try {
								var fieldName = $(this).data('field') || $(this).attr('id').replace('takeimage_', '');
								if (!fieldName) return;
								
								var $fileInput = $('#file_' + fieldName);
								if (!$fileInput.length) return;
								
								// Check if file is already attached
								if ($fileInput[0].files && $fileInput[0].files.length > 0) {
									return; // File already attached
								}
								
								var capturedImage = CF7Camera.capturedImages[fieldName];
								if (capturedImage) {
									// Attach photo silently for step navigation
									CF7Camera.attachPhotoToForm(fieldName, capturedImage, $fileInput);
								}
							} catch (err) {
								console.error('Error processing camera field:', err);
							}
						});
						return; // Skip validation for step navigation
					}
					
					var validationFailed = false;
					
					// Check each camera field - validate required fields and attach files
					$form.find('.takeimage').each(function() {
						try {
							var fieldName = $(this).data('field') || $(this).attr('id').replace('takeimage_', '');
							if (!fieldName) return;
							
							var $fileInput = $('#file_' + fieldName);
							if (!$fileInput.length) return;
							
							// Check if field is required
							var $wrapper = $fileInput.closest('.wpcf7-form-control-wrap');
							if (!$wrapper.length) {
								$wrapper = $fileInput.closest('.web-cam-row').closest('.wpcf7-form-control-wrap');
							}
							
							// Check multiple ways to determine if field is required
							var isRequired = $fileInput.attr('aria-required') === 'true' || 
							                 $wrapper.hasClass('wpcf7-validates-as-required') ||
							                 $wrapper.find('*').filter(function() {
							                 	return $(this).attr('aria-required') === 'true';
							                 }).length > 0;
							
							// Check if file is already attached
							var hasFile = $fileInput[0].files && $fileInput[0].files.length > 0;
							
							// If not attached, try to attach from captured image
							if (!hasFile) {
								var capturedImage = CF7Camera.capturedImages[fieldName];
								if (capturedImage) {
									// Attach photo using the helper function
									CF7Camera.attachPhotoToForm(fieldName, capturedImage, $fileInput);
									hasFile = $fileInput[0].files && $fileInput[0].files.length > 0;
								}
							}
							
							// Validate required fields - DO NOT add wpcf7-not-valid or aria-invalid here
							// Adding these blocks multi-step plugin from proceeding even after photo is taken
							// Server-side validation will handle errors; we only track for logging
							if (isRequired && !hasFile) {
								validationFailed = true;
								console.log('CF7 Camera Extension: Required camera field "' + fieldName + '" has no photo - server will validate');
							} else if (hasFile) {
								// Clear any validation errors when photo is present (in case of form re-render)
								if ($wrapper.length) {
									$wrapper.removeClass('wpcf7-not-valid');
									$wrapper.find('.wpcf7-not-valid-tip').remove();
								}
								if ($fileInput.length) {
									$fileInput.removeClass('wpcf7-not-valid');
									$fileInput.attr('aria-invalid', 'false');
								}
							}
						} catch (err) {
							console.error('Error processing camera field:', err);
						}
					});
					
					// Note: We don't prevent submission here to avoid interfering with multi-step plugins
					// Server-side validation will catch missing required photos and prevent final submission
					if (validationFailed) {
						console.log('CF7 Camera Extension: Validation failed for required camera field - server will handle');
						// Let the form submit - CF7's server-side validation will catch it
						// This prevents interference with multi-step form navigation
					}
				} catch (err) {
					console.error('Error in wpcf7beforesubmit:', err);
				}
			});
			
			// Also hook into form submit as additional backup - validate before CF7 processes
			$(document).on('submit', 'form.wpcf7-form', function(e) {
				try {
					var $form = $(this);
					
					// Check if this is a multi-step form navigation (not final submission)
					// Check the clicked button (if available)
					var $clickedButton = $(document.activeElement);
					if (!$clickedButton.is('input[type="submit"], button[type="submit"]')) {
						$clickedButton = $form.find('input[type="submit"]:focus, button[type="submit"]:focus');
					}
					
					// Also check all submit buttons for navigation indicators
					var $allSubmitButtons = $form.find('input[type="submit"], button[type="submit"]');
					var isStepNavigation = false;
					
					// Check clicked button and all submit buttons
					var buttonsToCheck = $clickedButton.length ? $clickedButton.add($allSubmitButtons) : $allSubmitButtons;
					
					buttonsToCheck.each(function() {
						if (isStepNavigation) return false; // Break loop
						
						var $btn = $(this);
						var buttonValue = ($btn.val() || $btn.text() || '').toLowerCase();
						var buttonClass = ($btn.attr('class') || '').toLowerCase();
						var buttonId = ($btn.attr('id') || '').toLowerCase();
						var buttonData = $btn.data();
						
						// Check if button indicates step navigation
						if (
							buttonValue.indexOf('next') !== -1 ||
							buttonValue.indexOf('continue') !== -1 ||
							buttonValue.indexOf('step') !== -1 ||
							buttonClass.indexOf('step') !== -1 ||
							buttonClass.indexOf('next') !== -1 ||
							buttonClass.indexOf('prev') !== -1 ||
							buttonClass.indexOf('back') !== -1 ||
							buttonId.indexOf('next') !== -1 ||
							buttonId.indexOf('step') !== -1 ||
							buttonData.step !== undefined ||
							buttonData.action === 'next' ||
							buttonData.action === 'prev' ||
							buttonData.action === 'back'
						) {
							isStepNavigation = true;
							return false; // Break loop
						}
					});
					
					// Also check form for multi-step indicators
					if (!isStepNavigation) {
						isStepNavigation = 
							$form.hasClass('multi-step') ||
							$form.hasClass('wpcf7-multistep') ||
							$form.find('[data-step], .wpcf7-step, .step-indicator, .step-next, .step-prev, .step-back').length > 0 ||
							$form.find('input[name*="step"], input[name*="current_step"], input[name*="form_step"]').length > 0;
					}
					
					// If this is step navigation, only attach files but don't validate
					if (isStepNavigation) {
						console.log('CF7 Camera Extension: Step navigation detected, skipping validation');
						// Still try to attach files if available
						$form.find('.takeimage').each(function() {
							try {
								var fieldName = $(this).data('field') || $(this).attr('id').replace('takeimage_', '');
								if (!fieldName) return;
								
								var $fileInput = $('#file_' + fieldName);
								if (!$fileInput.length) return;
								
								// Check if file is already attached
								if ($fileInput[0].files && $fileInput[0].files.length > 0) {
									return; // File already attached
								}
								
								var capturedImage = CF7Camera.capturedImages[fieldName];
								if (capturedImage) {
									// Attach photo silently for step navigation
									CF7Camera.attachPhotoToForm(fieldName, capturedImage, $fileInput);
								}
							} catch (err) {
								console.error('Error processing camera field on submit:', err);
							}
						});
						return; // Skip validation for step navigation
					}
					
					var validationFailed = false;
					
					// Check each camera field - validate required fields and attach files
					$form.find('.takeimage').each(function() {
						try {
							var fieldName = $(this).data('field') || $(this).attr('id').replace('takeimage_', '');
							if (!fieldName) return;
							
							var $fileInput = $('#file_' + fieldName);
							if (!$fileInput.length) return;
							
							// Check if field is required
							var $wrapper = $fileInput.closest('.wpcf7-form-control-wrap');
							if (!$wrapper.length) {
								$wrapper = $fileInput.closest('.web-cam-row').closest('.wpcf7-form-control-wrap');
							}
							
							var isRequired = $fileInput.attr('aria-required') === 'true' || 
							                 $wrapper.hasClass('wpcf7-validates-as-required');
							
							// Check if file is already attached
							var hasFile = $fileInput[0].files && $fileInput[0].files.length > 0;
							
							// If not attached, try to attach from captured image
							if (!hasFile) {
								var capturedImage = CF7Camera.capturedImages[fieldName];
								if (capturedImage) {
									// Attach photo using the helper function
									CF7Camera.attachPhotoToForm(fieldName, capturedImage, $fileInput);
									hasFile = $fileInput[0].files && $fileInput[0].files.length > 0;
								}
							}
							
							// Validate required fields - DO NOT add wpcf7-not-valid or aria-invalid here
							// Adding these blocks multi-step plugin from proceeding even after photo is taken
							// Server-side validation will handle errors
							if (isRequired && !hasFile) {
								validationFailed = true;
								console.log('CF7 Camera Extension: Required camera field "' + fieldName + '" has no photo - server will validate');
							} else if (hasFile) {
								// Clear any validation errors when photo is present
								if ($wrapper.length) {
									$wrapper.removeClass('wpcf7-not-valid');
									$wrapper.find('.wpcf7-not-valid-tip').remove();
								}
								if ($fileInput.length) {
									$fileInput.removeClass('wpcf7-not-valid');
									$fileInput.attr('aria-invalid', 'false');
								}
							}
						} catch (err) {
							console.error('Error processing camera field on submit:', err);
						}
					});
					
					// Note: We don't prevent submission here to avoid interfering with multi-step plugins
					// Server-side validation will catch missing required photos and prevent final submission
					if (validationFailed) {
						console.log('CF7 Camera Extension: Validation failed for required camera field - server will handle');
						// Let the form submit - CF7's server-side validation will catch it
						// This prevents interference with multi-step form navigation
					}
				} catch (err) {
					console.error('Error in form submit:', err);
				}
			});
		},
		
		/**
		 * Initialize a camera field (simplified - matches reference plugin structure)
		 */
		initField: function(fieldName) {
			if (!$('#takeimage_' + fieldName).length) {
				return; // Field doesn't exist
			}
			
			if ($('#takeimage_' + fieldName).data('initialized')) {
				return; // Already initialized
			}
			
			$('#takeimage_' + fieldName).data('initialized', true);
			
			var $cameraDiv = $('#my_camera_' + fieldName);
			var $previewDiv = $('#results_' + fieldName);
			var $takeBtn = $('#takeimage_' + fieldName);
			var $hiddenInput = $('#image_' + fieldName);
			var $fileInput = $('#file_' + fieldName);
			var $photoActions = $('#photo_actions_' + fieldName);
			var $retakeBtn = $('#retake_' + fieldName);
			
			// Check if camera div exists
			if (!$cameraDiv.length) {
				console.error('CF7 Camera Extension: Camera div not found for field:', fieldName);
				return;
			}
			
			// Remove any existing placeholder messages
			$cameraDiv.find('.camera-placeholder').remove();
			
			// Create video element if it doesn't exist (initially visible for preview)
			if ($cameraDiv.find('video').length === 0) {
				var $video = $('<video id="video_' + fieldName + '" autoplay playsinline></video>');
				$cameraDiv.append($video);
				console.log('CF7 Camera Extension: Video element created for field:', fieldName);
			}
			
			// Switch camera button is rendered in PHP - ensure it's visible and has click handler
			var $switchBtn = $cameraDiv.find('.camera-switch-btn');
			if ($switchBtn.length) {
				$switchBtn.css({
					'position': 'absolute',
					'top': '8px',
					'right': '8px',
					'z-index': '999',
					'display': 'flex',
					'opacity': '1',
					'visibility': 'visible'
				});
			}
			
			// Add a loading placeholder
			if ($cameraDiv.find('.camera-loading').length === 0) {
				var $loading = $('<div class="camera-loading" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); color: #fff; z-index: 1;">Loading camera...</div>');
				$cameraDiv.append($loading);
			}
			
			// Create canvas element if it doesn't exist (initially hidden)
			if ($cameraDiv.find('canvas').length === 0) {
				var $canvas = $('<canvas id="canvas_' + fieldName + '"></canvas>');
				$canvas.css({
					'display': 'none',
					'width': '100%',
					'height': '100%',
					'position': 'absolute',
					'top': '0',
					'left': '0',
					'object-fit': 'cover'
				});
				$cameraDiv.append($canvas);
			}
			
			var $video = $('#video_' + fieldName);
			var $canvas = $('#canvas_' + fieldName);
			
			// Check if elements exist
			if (!$video.length || !$canvas.length) {
				console.error('Camera elements not found for field: ' + fieldName);
				return;
			}
			
			var video = $video[0];
			var canvas = $canvas[0];
			
			// Check if video/canvas elements are valid
			if (!video || !canvas) {
				console.error('Video or canvas element is null for field: ' + fieldName);
				return;
			}
			
			var ctx = canvas.getContext('2d');
			
			// Check HTTPS requirement
			var isSecure = location.protocol === 'https:' || 
			               location.hostname === 'localhost' || 
			               location.hostname === '127.0.0.1' ||
			               location.hostname.match(/^192\.168\./);
			
			if (!isSecure) {
				console.warn('CF7 Camera Extension: Camera requires HTTPS. Current protocol: ' + location.protocol);
				$cameraDiv.find('.camera-loading').remove();
				$cameraDiv.append('<div class="camera-placeholder" style="color: #fff; padding: 20px; text-align: center; background: rgba(0,0,0,0.7); border-radius: 4px;">Camera requires HTTPS connection. Please use https:// to access this page.</div>');
				return;
			}
			
			// Check if getUserMedia is available
			if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
				console.error('CF7 Camera Extension: getUserMedia API not available');
				$cameraDiv.find('.camera-loading').remove();
				$cameraDiv.append('<div class="camera-placeholder" style="color: #fff; padding: 20px; text-align: center; background: rgba(0,0,0,0.7); border-radius: 4px;">Camera API not supported in this browser.</div>');
				return;
			}
			
			// Ensure video is visible before starting camera
			$video.css({
				'display': 'block',
				'visibility': 'visible',
				'opacity': '1',
				'width': '100%',
				'height': '100%',
				'min-width': '100%',
				'min-height': '100%',
				'max-width': '100%',
				'max-height': '100%',
				'object-fit': 'cover',
				'background': '#000',
				'position': 'absolute',
				'top': '0',
				'left': '0'
			}).show();
			
			console.log('CF7 Camera Extension: Starting camera for field:', fieldName);
			console.log('CF7 Camera Extension: Video element:', $video.length ? 'found' : 'not found');
			console.log('CF7 Camera Extension: Video display:', $video.css('display'));
			console.log('CF7 Camera Extension: Video visibility:', $video.css('visibility'));
			
			// Initialize facing mode for this field (default: front camera)
			if (!CF7Camera.facingModes[fieldName]) {
				CF7Camera.facingModes[fieldName] = 'user';
			}
			
			// Switch camera button click handler
			$cameraDiv.find('.camera-switch-btn').off('click').on('click', function(e) {
				e.preventDefault();
				// Allow switch even if camera not yet started (e.g. after retake)
				var currentField = CF7Camera.currentField || fieldName;
				if (currentField !== fieldName) return;
				// Toggle between front and back camera
				CF7Camera.facingModes[fieldName] = CF7Camera.facingModes[fieldName] === 'environment' ? 'user' : 'environment';
				// Stop current stream and clear video
				CF7Camera.stopCamera();
				if (video && video.srcObject) {
					video.srcObject = null;
				}
				$cameraDiv.find('.camera-loading').remove();
				$cameraDiv.append('<div class="camera-loading" style="position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); color: #fff; z-index: 10;">Switching camera...</div>');
				// Delay before requesting new camera - mobile devices need time to release the previous stream
				setTimeout(function() {
					CF7Camera.startCamera(video, fieldName, function() {
						$cameraDiv.find('.camera-loading').remove();
					}, function(err) {
						$cameraDiv.find('.camera-loading').remove();
						console.error('CF7 Camera Extension: Failed to switch camera:', err);
						// Revert facing mode on failure
						CF7Camera.facingModes[fieldName] = CF7Camera.facingModes[fieldName] === 'user' ? 'environment' : 'user';
					});
				}, 300);
			});
			
			// Start camera automatically to show preview
			CF7Camera.startCamera(video, fieldName, function() {
				console.log('CF7 Camera Extension: Camera preview started successfully for field: ' + fieldName);
				
				// Remove loading placeholder
				$cameraDiv.find('.camera-loading').remove();
				
				// Ensure video is visible
				$video.css({
					'display': 'block',
					'visibility': 'visible',
					'opacity': '1',
					'width': '100%',
					'max-width': '100%',
					'height': 'auto'
				}).show();
				
				// Force video to play and be visible
				if (video.readyState >= 2) {
					video.play().catch(function(err) {
						console.error('CF7 Camera Extension: Error playing video after start:', err);
					});
				}
				
				// Wait for video to actually start playing
				video.addEventListener('playing', function() {
					console.log('CF7 Camera Extension: Video is now playing for field:', fieldName);
					$cameraDiv.find('.camera-loading').remove();
				}, { once: true });
			}, function(error) {
				console.error('CF7 Camera Extension: Camera initialization error for field ' + fieldName + ':', error);
				
				// Remove loading placeholder
				$cameraDiv.find('.camera-loading').remove();
				
				// Show user-friendly error message
				var errorMsg = 'Unable to access camera. ';
				if (error && error.message) {
					errorMsg += error.message;
				} else {
					errorMsg += 'Please check browser permissions and ensure HTTPS is enabled.';
				}
				$cameraDiv.append('<div class="camera-placeholder" style="color: #fff; padding: 20px; text-align: center; background: rgba(0,0,0,0.7); border-radius: 4px;">' + errorMsg + '</div>');
			});
			
			// Take snapshot button click handler
			$takeBtn.on('click', function(e) {
				e.preventDefault();
				
				// Hide canvas if it was showing from previous capture
				$canvas.hide();
				
				// If camera is not started, start it first
				if (!CF7Camera.stream || CF7Camera.currentField !== fieldName) {
					// Show video before starting camera
					$video.show().css({
						'display': 'block',
						'visibility': 'visible'
					});
					CF7Camera.startCamera(video, fieldName, function() {
						// Camera started, now take snapshot immediately
						CF7Camera.capturePhoto(video, canvas, ctx, function(imageData) {
							CF7Camera.capturedImages[fieldName] = imageData;
							// Hide video element (#video_camera-xxxxx) - force hide with inline style
							$video.hide().css({
								'display': 'none',
								'visibility': 'hidden'
							});
							// Show canvas element (#canvas_camera-xxxxx) with captured photo
							$canvas.css({
								'display': 'block',
								'width': '100%',
								'height': '100%',
								'min-width': '100%',
								'min-height': '100%',
								'max-width': '100%',
								'max-height': '100%',
								'visibility': 'visible',
								'object-fit': 'cover',
								'position': 'absolute',
								'top': '0',
								'left': '0'
							}).show();
							// Hide the preview div to avoid showing duplicate image
							$previewDiv.hide();
							$hiddenInput.val(imageData);
							$photoActions.css('display', 'inline-flex').show();
							// Stop camera since we're showing the captured photo
							CF7Camera.stopCamera();
							// Hide switch camera button
							$cameraDiv.find('.camera-switch-btn').hide();
							// Automatically attach photo to form
							CF7Camera.attachPhotoToForm(fieldName, imageData, $fileInput);
						});
					}, function(error) {
						console.error('Camera error:', error);
						$video.hide();
						alert('Unable to access camera. Please check permissions.');
					});
				} else {
					// Camera already running, just take snapshot
					CF7Camera.capturePhoto(video, canvas, ctx, function(imageData) {
						CF7Camera.capturedImages[fieldName] = imageData;
						// Hide video element (#video_camera-xxxxx) - force hide with inline style
						$video.hide().css({
							'display': 'none',
							'visibility': 'hidden'
						});
						// Show canvas element (#canvas_camera-xxxxx) with captured photo
						$canvas.css({
							'display': 'block',
							'width': '100%',
							'height': '100%',
							'min-width': '100%',
							'min-height': '100%',
							'max-width': '100%',
							'max-height': '100%',
							'visibility': 'visible',
							'object-fit': 'cover',
							'position': 'absolute',
							'top': '0',
							'left': '0'
						}).show();
						// Hide the preview div to avoid showing duplicate image
						$previewDiv.hide();
						$hiddenInput.val(imageData);
						$photoActions.css('display', 'inline-flex').show();
						// Stop camera since we're showing the captured photo
						CF7Camera.stopCamera();
						// Hide switch camera button
						$cameraDiv.find('.camera-switch-btn').hide();
						// Automatically attach photo to form
						CF7Camera.attachPhotoToForm(fieldName, imageData, $fileInput);
					});
				}
			});
			
			// Retake photo button click handler
			$retakeBtn.on('click', function(e) {
				e.preventDefault();
				// Clear the captured image
				delete CF7Camera.capturedImages[fieldName];
				$hiddenInput.val('');
				$previewDiv.html('Your captured image will appear here...').show();
				$photoActions.hide();
				// Clear file input
				if ($fileInput.length && $fileInput[0].files) {
					$fileInput[0].value = '';
					// Trigger change event to notify CF7
					$fileInput.trigger('change');
					var changeEvent = new Event('change', { bubbles: true });
					$fileInput[0].dispatchEvent(changeEvent);
				}
				// Show switch camera button again
				$cameraDiv.find('.camera-switch-btn').show();
				// Hide canvas and show video again for retake
				$canvas.hide().css({
					'display': 'none',
					'visibility': 'hidden'
				});
				$video.show().css({
					'display': 'block',
					'visibility': 'visible',
					'width': '100%',
					'height': '100%',
					'min-width': '100%',
					'min-height': '100%',
					'max-width': '100%',
					'max-height': '100%',
					'object-fit': 'cover',
					'position': 'absolute',
					'top': '0',
					'left': '0'
				});
				// Restart camera preview
				CF7Camera.startCamera(video, fieldName, function() {
					console.log('Camera preview restarted for retake');
				}, function(error) {
					console.error('Camera error:', error);
					$video.hide().css('display', 'none');
				});
			});
		},
		
		/**
		 * Start camera
		 */
		startCamera: function(video, fieldName, onSuccess, onError) {
			// Stop any existing stream
			if (CF7Camera.stream) {
				CF7Camera.stopCamera();
			}
			
			// Check if camera API is available
			if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
				var errorMsg = 'Camera API not available. ';
				if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
					errorMsg += 'Camera requires HTTPS or localhost.';
				} else {
					errorMsg += 'Your browser may not support camera access.';
				}
				console.error(errorMsg);
				if (onError) {
					onError(new Error(errorMsg));
				}
				return;
			}
			
			// Use stored facing mode for this field, or default to environment (back camera)
			var facingMode = CF7Camera.facingModes && CF7Camera.facingModes[fieldName] ? CF7Camera.facingModes[fieldName] : 'user';
			
			// Use facingMode - try 'exact' first for mobile switch, fallback to string in catch
			var videoConstraints = {
				facingMode: facingMode,
				width: { ideal: 1280 },
				height: { ideal: 720 }
			};
			
			var constraints = {
				video: videoConstraints
			};
			
			console.log('CF7 Camera Extension: Attempting to access camera for field:', fieldName, 'facingMode:', facingMode);
			console.log('CF7 Camera Extension: Protocol:', location.protocol);
			console.log('CF7 Camera Extension: Hostname:', location.hostname);
			
			navigator.mediaDevices.getUserMedia(constraints)
				.then(function(stream) {
					console.log('CF7 Camera Extension: Camera access granted for field:', fieldName);
					CF7Camera.stream = stream;
					CF7Camera.video = video;
					CF7Camera.currentField = fieldName;
					video.srcObject = stream;
					
					// Wait for video metadata to load
					video.addEventListener('loadedmetadata', function() {
						console.log('CF7 Camera Extension: Video metadata loaded, dimensions:', video.videoWidth, 'x', video.videoHeight);
						
						// Ensure video is visible and properly sized
						var $videoEl = $('#video_' + fieldName);
						$videoEl.css({
							'display': 'block',
							'visibility': 'visible',
							'opacity': '1',
							'width': '100%',
							'height': '100%',
							'min-width': '100%',
							'min-height': '100%',
							'max-width': '100%',
							'max-height': '100%',
							'object-fit': 'cover',
							'position': 'absolute',
							'top': '0',
							'left': '0'
						}).show();
						
						// Remove loading placeholder
						$('#my_camera_' + fieldName).find('.camera-loading').remove();
						
						var $canvas = $('#canvas_' + fieldName);
						if ($canvas.length && video.videoWidth && video.videoHeight) {
							$canvas.attr('width', video.videoWidth);
							$canvas.attr('height', video.videoHeight);
						}
					}, { once: true });
					
					video.play().then(function() {
						console.log('CF7 Camera Extension: Video playing successfully for field:', fieldName);
						
						// Ensure video is visible after play starts
						var $videoEl = $('#video_' + fieldName);
						$videoEl.css({
							'display': 'block',
							'visibility': 'visible',
							'opacity': '1',
							'width': '100%',
							'height': '100%',
							'min-width': '100%',
							'min-height': '100%',
							'object-fit': 'cover',
							'position': 'absolute',
							'top': '0',
							'left': '0'
						}).show();
						
						// Remove loading placeholder
						$('#my_camera_' + fieldName).find('.camera-loading').remove();
						
						if (onSuccess) {
							onSuccess();
						}
					}).catch(function(error) {
						console.error('CF7 Camera Extension: Error playing video:', error);
						
						// Remove loading placeholder
						$('#my_camera_' + fieldName).find('.camera-loading').remove();
						
						if (onError) {
							onError(error);
						}
					});
				})
				.catch(function(error) {
					console.error('CF7 Camera Extension: Error accessing camera for field', fieldName, ':', error);
					console.error('CF7 Camera Extension: Error name:', error.name);
					console.error('CF7 Camera Extension: Error message:', error.message);
					console.error('CF7 Camera Extension: Current protocol:', location.protocol);
					console.error('CF7 Camera Extension: Current hostname:', location.hostname);
					
					var errorMsg = 'Unable to access camera. ';
					if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
						errorMsg += 'Camera permission was denied. Please allow camera access in your browser settings.';
					} else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
						errorMsg += 'No camera found on this device.';
					} else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
						errorMsg += 'Camera is already in use by another application.';
					} else if (error.name === 'NotSupportedError') {
						errorMsg += 'Camera API not supported. This page must be served over HTTPS (or localhost).';
					} else {
						errorMsg += error.message || 'Unknown error occurred.';
					}
					if (onError) {
						onError(new Error(errorMsg));
					}
				});
		},
		
		/**
		 * Capture photo from video stream
		 */
		capturePhoto: function(video, canvas, ctx, callback) {
			if (!video || !canvas || !ctx) {
				return;
			}
			
			// Wait for video to be ready
			if (video.readyState < 2) {
				video.addEventListener('loadedmetadata', function() {
					CF7Camera.capturePhoto(video, canvas, ctx, callback);
				}, { once: true });
				return;
			}
			
			// Set canvas dimensions to match video
			canvas.width = video.videoWidth || video.clientWidth;
			canvas.height = video.videoHeight || video.clientHeight;
			
			// Draw video frame to canvas
			ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
			
			// Convert canvas to blob/data URL
			if (canvas.toBlob) {
				canvas.toBlob(function(blob) {
					if (!blob) {
						// Fallback to data URL if toBlob fails
						var dataURL = canvas.toDataURL('image/jpeg', 0.9);
						if (callback) {
							callback(dataURL);
						}
						return;
					}
					
					var reader = new FileReader();
					reader.onloadend = function() {
						if (callback) {
							callback(reader.result);
						}
					};
					reader.readAsDataURL(blob);
				}, 'image/jpeg', 0.9);
			} else {
				// Fallback for browsers without toBlob
				var dataURL = canvas.toDataURL('image/jpeg', 0.9);
				if (callback) {
					callback(dataURL);
				}
			}
		},
		
		/**
		 * Attach photo to form automatically
		 */
		attachPhotoToForm: function(fieldName, imageData, $fileInput) {
			if (!$fileInput || !$fileInput.length || !imageData) {
				return;
			}
			
			try {
				var blob = CF7Camera.dataURLtoBlob(imageData);
				var fileName = 'camera-photo-' + Date.now() + '-' + fieldName + '.jpg';
				var file = new File([blob], fileName, {
					type: 'image/jpeg',
					lastModified: Date.now()
				});
				
				// Set file to input using DataTransfer
				var dataTransfer = new DataTransfer();
				dataTransfer.items.add(file);
				$fileInput[0].files = dataTransfer.files;
				
				// Clear validation errors - critical for multi-step forms to allow "Next" after taking photo
				var $wrapper = $fileInput.closest('.wpcf7-form-control-wrap');
				if (!$wrapper.length) {
					$wrapper = $fileInput.closest('.web-cam-row').closest('.wpcf7-form-control-wrap');
				}
				if ($wrapper.length) {
					$wrapper.removeClass('wpcf7-not-valid');
					$wrapper.find('.wpcf7-not-valid-tip').remove();
				}
				$fileInput.removeClass('wpcf7-not-valid');
				$fileInput.attr('aria-invalid', 'false');
				
				// Trigger change event so CF7 picks it up
				$fileInput.trigger('change');
				var changeEvent = new Event('change', { bubbles: true });
				$fileInput[0].dispatchEvent(changeEvent);
				
				// Also trigger input event
				var inputEvent = new Event('input', { bubbles: true });
				$fileInput[0].dispatchEvent(inputEvent);
				
				console.log('Photo automatically attached for field: ' + fieldName);
			} catch (err) {
				console.error('Error attaching photo automatically:', err);
			}
		},
		
		/**
		 * Use captured photo - convert to file and set to input
		 * Simple version: just set the file directly
		 */
		usePhoto: function(imageData, $fileInput, fieldName, maxSize, onSuccess, onError) {
			try {
				// Convert data URL to blob
				var blob = CF7Camera.dataURLtoBlob(imageData);
				
				// Check file size
				if (blob.size > maxSize) {
					if (onError) {
						onError('File size exceeds maximum allowed size.');
					}
					return;
				}
				
				// Create File object from blob
				var fileName = 'camera-photo-' + Date.now() + '-' + fieldName + '.jpg';
				var file = new File([blob], fileName, {
					type: 'image/jpeg',
					lastModified: Date.now()
				});
				
				// Set file to input using DataTransfer
				var dataTransfer = new DataTransfer();
				dataTransfer.items.add(file);
				$fileInput[0].files = dataTransfer.files;
				
				// Clear validation errors
				var $wrapper = $fileInput.closest('.wpcf7-form-control-wrap');
				$wrapper.removeClass('wpcf7-not-valid');
				$wrapper.find('.wpcf7-not-valid-tip').remove();
				$fileInput.removeClass('wpcf7-not-valid');
				$fileInput.attr('aria-invalid', 'false');
				
				// Trigger change event so CF7 picks it up
				$fileInput.trigger('change');
				var changeEvent = new Event('change', { bubbles: true });
				$fileInput[0].dispatchEvent(changeEvent);
				
				if (onSuccess) {
					onSuccess();
				}
			} catch (e) {
				console.error('Error setting file:', e);
				if (onError) {
					onError('Failed to attach photo to form.');
				}
			}
		},
		
		
		/**
		 * Convert data URL to Blob
		 */
		dataURLtoBlob: function(dataURL) {
			var arr = dataURL.split(',');
			var mime = arr[0].match(/:(.*?);/)[1];
			var bstr = atob(arr[1]);
			var n = bstr.length;
			var u8arr = new Uint8Array(n);
			
			while (n--) {
				u8arr[n] = bstr.charCodeAt(n);
			}
			
			return new Blob([u8arr], { type: mime });
		},
		
		/**
		 * Stop camera stream
		 */
		stopCamera: function() {
			if (CF7Camera.stream) {
				CF7Camera.stream.getTracks().forEach(function(track) {
					track.stop();
				});
				CF7Camera.stream = null;
			}
			
			if (CF7Camera.video) {
				CF7Camera.video.srcObject = null;
				CF7Camera.video = null;
			}
		},
		
		/**
		 * Cleanup on form submission
		 */
		cleanup: function() {
			CF7Camera.stopCamera();
			CF7Camera.capturedImages = {};
			CF7Camera.currentField = null;
		},
		
		/**
		 * Ensure camera files are included in FormData
		 */
		ensureFilesInFormData: function($form) {
			$form.find('.cf7-camera-container').each(function() {
				var $container = $(this);
				var $wrapper = $container.closest('.wpcf7-form-control-wrap');
				var $fileInput = $wrapper.find('input[type="file"]');
				
				// Verify file is set
				if ($fileInput[0].files && $fileInput[0].files.length > 0) {
					// File is set, trigger change event to ensure CF7 picks it up
					var changeEvent = new Event('change', { bubbles: true, cancelable: true });
					$fileInput[0].dispatchEvent(changeEvent);
					
					// Also trigger input event
					var inputEvent = new Event('input', { bubbles: true, cancelable: true });
					$fileInput[0].dispatchEvent(inputEvent);
				}
			});
		},
		
		/**
		 * Show status message
		 */
		showStatus: function($status, message, type) {
			if (!$status || !$status.length) {
				return;
			}
			
			$status.removeClass('success error info').addClass(type);
			$status.text(message);
			
			if (message) {
				$status.fadeIn();
				
				// Auto-hide after 5 seconds for success/info messages
				if (type === 'success' || type === 'info') {
					setTimeout(function() {
						$status.fadeOut();
					}, 5000);
				}
			} else {
				$status.fadeOut();
			}
		},
		
		/**
		 * Get error message from error object
		 */
		getErrorMessage: function(error) {
			if (!error) {
				return cf7Camera.strings.cameraError;
			}
			
			var errorMessages = {
				'NotAllowedError': cf7Camera.strings.cameraPermissionDenied,
				'NotFoundError': cf7Camera.strings.cameraNotSupported,
				'NotReadableError': cf7Camera.strings.cameraError,
				'OverconstrainedError': cf7Camera.strings.cameraError,
				'SecurityError': cf7Camera.strings.cameraPermissionDenied,
				'TypeError': cf7Camera.strings.cameraNotSupported
			};
			
			return errorMessages[error.name] || error.message || cf7Camera.strings.cameraError;
		},
		
		/**
		 * Show validation error
		 */
		showValidationError: function($wrapper, message) {
			$wrapper.addClass('wpcf7-not-valid');
			$wrapper.find('input').addClass('wpcf7-not-valid');
			$wrapper.find('input').attr('aria-invalid', 'true');
			
			// Remove existing error tip
			$wrapper.find('.wpcf7-not-valid-tip').remove();
			
			// Add error tip
			var $errorTip = $('<span class="wpcf7-not-valid-tip" aria-hidden="true"></span>');
			$errorTip.text(message);
			$wrapper.append($errorTip);
			
			// Scroll to error
			$('html, body').animate({
				scrollTop: $wrapper.offset().top - 100
			}, 500);
		}
	};
	
	// Initialize when DOM is ready
	$(document).ready(function() {
		try {
			console.log('CF7 Camera Extension: DOM ready, checking for camera fields...');
			// Wait for CF7 to be available
			if (typeof wpcf7 !== 'undefined') {
				console.log('CF7 Camera Extension: CF7 is available');
				// Small delay to ensure CF7 is fully initialized
				setTimeout(function() {
					try {
						CF7Camera.init();
					} catch (err) {
						console.error('CF7 Camera Extension initialization error:', err);
						// Don't block CF7 if initialization fails
					}
				}, 100);
			} else {
				console.log('CF7 Camera Extension: Waiting for CF7 to load...');
				// Wait for CF7 to load
				$(document).on('wpcf7loaded', function() {
					try {
						console.log('CF7 Camera Extension: CF7 loaded, initializing...');
						setTimeout(function() {
							CF7Camera.init();
						}, 100);
					} catch (err) {
						console.error('CF7 Camera Extension initialization error:', err);
						// Don't block CF7 if initialization fails
					}
				});
			}
		} catch (err) {
			console.error('CF7 Camera Extension: Error in ready handler:', err);
			// Never block CF7 - let it work normally
		}
	});
	
	// Also initialize on CF7 form load
	$(document).on('wpcf7loaded', function() {
		try {
			console.log('CF7 Camera Extension: wpcf7loaded event fired');
			// Small delay to ensure everything is ready
			setTimeout(function() {
				try {
					CF7Camera.init();
				} catch (err) {
					console.error('CF7 Camera Extension initialization error:', err);
					// Don't block CF7 if initialization fails
				}
			}, 100);
		} catch (err) {
			console.error('CF7 Camera Extension: Error in wpcf7loaded handler:', err);
			// Never block CF7 - let it work normally
		}
	});
	
	} catch (err) {
		// If anything fails at the top level, log it but don't break CF7
		console.error('CF7 Camera Extension: Critical error -', err);
		// CF7 should continue working normally
	}
	
})(jQuery);
