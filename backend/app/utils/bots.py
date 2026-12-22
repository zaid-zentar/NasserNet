"""Bot and script detection from the User-Agent header, for analytics only."""

from __future__ import annotations

import re

# Crawlers, link-preview fetchers, headless browsers, monitoring and HTTP libraries.
_BOT_PATTERN = re.compile(
    # "Googlebot/2.1", "bingbot;", "Slackbot 1.0" - but not phone models such as
    # "Cubot X30", hence "bot" followed by "/", ";", ")", " (" or a version " 1".
    r"bot[/;)]|bot \d|bot \(|crawl|spider|slurp|archiver|headless|phantomjs|selenium|puppeteer|"
    r"playwright|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|"
    r"facebookexternalhit|embedly|quora link|bitlybot|"
    r"curl/|wget/|python-requests|python-urllib|aiohttp|httpx|axios/|node-fetch|"
    r"go-http-client|okhttp|java/|libwww|scrapy|postman",
    re.IGNORECASE,
)


def is_bot(user_agent: str | None) -> bool:
    """True for automated clients. A missing User-Agent counts as a bot:
    every real browser sends one."""
    if not user_agent or not user_agent.strip():
        return True
    return _BOT_PATTERN.search(user_agent) is not None
