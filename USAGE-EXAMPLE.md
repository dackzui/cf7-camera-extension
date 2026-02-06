# Usage Examples

## Basic Camera Field

Add a simple camera field to your form:

```
[camera photo]
```

## Required Camera Field

Make the camera field required:

```
[camera* photo]
```

## Camera Field with Custom Options

```
[camera* photo limit:10485760 accept:image/jpeg,image/png class:my-custom-class]
```

- `limit:10485760` - Sets max file size to 10MB (in bytes)
- `accept:image/jpeg,image/png` - Only accepts JPEG and PNG files
- `class:my-custom-class` - Adds custom CSS class

## Complete Form Example

```
<label> Your Name (required)
    [text* your-name] </label>

<label> Your Email (required)
    [email* your-email] </label>

<label> Take a Photo
    [camera* photo] </label>

<label> Your Message
    [textarea your-message] </label>

[submit "Send"]
```

## Email Template Example

### HTML Email Body:

```
Subject: New Contact Form Submission

Hello,

You have received a new form submission:

Name: [your-name]
Email: [your-email]

Photo:
[camera-photo]

Message:
[your-message]

---
This email was sent from your website.
```

### Plain Text Email Body:

```
Subject: New Contact Form Submission

Hello,

You have received a new form submission:

Name: [your-name]
Email: [your-email]

Photo: [camera-photo]

Message:
[your-message]

---
This email was sent from your website.
```

## Notes

- The photo will be automatically attached to the email
- In HTML emails, `[camera-photo]` will display as an embedded image
- In plain text emails, `[camera-photo]` will show the filename
- The field name in the mail tag must match the field name in the form tag (case-sensitive)
