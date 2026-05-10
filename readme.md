# GlobalExam AI Study Helper

GlobalExam AI Study Helper is a Firefox extension that helps users study on GlobalExam by extracting visible exercise content from the current page and sending it to the user's own Gemini API key for learning assistance.

The extension is designed as a study aid. It does **not** automatically submit answers, validate exercises, or finish activities.

## Features

- Extracts visible GlobalExam exercise text.
- Extracts available answer choices.
- Supports lesson context, including transcript and vocabulary.
- Sends the extracted content to Gemini using the user's own API key.
- Displays Gemini's answer suggestions in a draggable on-page panel.
- Supports manual query and optional URL-based query when GlobalExam content pages change.
- Allows the user to choose the Gemini model.
- Stores API key, selected model, panel position, lesson context, and user consent locally in Firefox storage.

## Important Notice

This extension is intended for personal study assistance only.

Users are responsible for following GlobalExam's terms of use and any rules set by their school, employer, or training provider.

The extension does not guarantee that AI-generated answers are correct.

## Privacy

This extension does not operate its own external server.

When the user clicks **Ask**, the extension may send the following visible page content to the Gemini API:

- Current exercise text
- Answer choices
- Fill-in-the-blank markers
- Lesson transcript, if extracted
- Vocabulary, if extracted
- Page URL

The request is sent directly from the user's browser to Google's Gemini API using the API key provided by the user.

The following data is stored locally in Firefox browser storage:

- Gemini API key
- Selected Gemini model
- Lesson context
- User consent preference
- Panel position
- URL auto-query preference

The extension does not sell user data and does not send data to any server controlled by the extension developer.

## Requirements

- Firefox
- A GlobalExam account
- A Gemini API key from Google AI Studio

You can create a Gemini API key from Google AI Studio.

## Installation for Development

1. Clone or download this repository.

2. Open Firefox.

3. Go to:

```text
about:debugging#/runtime/this-firefox