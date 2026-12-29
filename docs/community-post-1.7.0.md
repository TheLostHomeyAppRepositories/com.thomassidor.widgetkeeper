<!--
A reply in the Homey Community topic (homeyCommunityTopicId 160453) announcing 1.7.0 in the test version.
Paste everything below this comment into the forum editor.

- Post it once 1.7.0 is released to Test, so the link opens 1.7.0. The full list and the widget pages are on GitHub main:
  merge v1.7.0 into main and push before posting. The poster is docs/whats-next-1.7.0.webp: upload it to the post.
- Update the first post too (community-post.md): 1.6.1 is live, 1.7.0 in Test.
-->

## :test_tube: Widgetkeeper 1.7.0 is in testing

This one is mostly for web dashboards, above all on a wall tablet: https://homey.app/a/com.thomassidor.widgetkeeper/test/

* **Several pages in one dashboard.** Swipe between them or tap the dots, as on Homey's own dashboards. A page you come back to is there at once, with its values up to date. **Add page** is at the bottom of the editor, and can start from a copy of a dashboard you already have. Thanks for the idea, @EdP!
* **A large popup,** about 85% of the page with the dashboard still in sight around it, for a doorbell camera for example. Also @EdP's request. Live video is easier to find on the Flow card now.
* **Tablets that wake up right.** After a long sleep, the first tap worked but the change didn't always show. Now it does.
* **No more jumping** while a dashboard opens. If you'd rather see it all at once, turn on *Show everything at once* in the web dashboard settings, under Screen.
* **Widget Builder: see that you pressed.** A button can light up, show a bar or an outline for a second, right as you tap.
* **Widget Builder: your own icons** work now. Thanks for reporting it, @Matthias_Konenberg.
* **Cameras** that seldom renew their picture keep the last frame of live view, with its time, until they have a new one. @Leeuwhoofd's request.

The dashboards, widgets and Flows you have stay as they are.

I'd love to hear how the pages feel on your tablet, and whether your camera keeps its still.

Full list: https://github.com/thomassidor/widgetkeeper/blob/main/CHANGELOG.md
