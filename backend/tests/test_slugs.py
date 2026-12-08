import asyncio

from app.core.slugs import SLUG_BASE_MAX, slugify, unique_slug

NON_LATIN = "東京"  # "Tokyo" in kanji -> slugifies to ""


async def _never_taken(_slug):
    return False


async def _always_taken(_slug):
    return True


def test_slugify():
    assert slugify("Acme Corp, Inc.") == "acme-corp-inc"
    assert slugify("  ---  ") == ""
    assert slugify(NON_LATIN) == ""


def test_unique_slug_free():
    assert asyncio.run(unique_slug("Acme", _never_taken)) == "acme"


def test_unique_slug_collision_gets_suffix():
    taken = {"acme"}

    async def is_taken(slug):
        return slug in taken

    slug = asyncio.run(unique_slug("Acme", is_taken))
    assert slug.startswith("acme-") and len(slug) == len("acme-") + 6


def test_unique_slug_empty_name_and_length_cap():
    assert asyncio.run(unique_slug(NON_LATIN, _never_taken)) == "company"
    assert len(asyncio.run(unique_slug("a" * 300, _never_taken))) == SLUG_BASE_MAX


def test_unique_slug_gives_up_with_long_suffix():
    slug = asyncio.run(unique_slug("Acme", _always_taken))
    assert slug.startswith("acme-") and len(slug) == len("acme-") + 12
