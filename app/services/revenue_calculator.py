from typing import Dict
from datetime import datetime, timedelta

# Country-specific RPM rates (Revenue Per Mille - per 1000 views) in USD
RPM_RATES = {
    "US": 8.50,  # United States
    "GB": 7.20,  # United Kingdom
    "CA": 6.80,  # Canada
    "AU": 6.50,  # Australia
    "DE": 5.90,  # Germany
    "FR": 5.50,  # France
    "IT": 4.80,  # Italy
    "ES": 4.50,  # Spain
    "NL": 5.70,  # Netherlands
    "SE": 6.00,  # Sweden
    "NO": 6.20,  # Norway
    "DK": 5.80,  # Denmark
    "FI": 5.60,  # Finland
    "BR": 2.80,  # Brazil
    "MX": 2.50,  # Mexico
    "AR": 2.30,  # Argentina
    "IN": 1.50,  # India
    "PK": 1.20,  # Pakistan
    "BD": 1.10,  # Bangladesh
    "ID": 1.80,  # Indonesia
    "PH": 1.70,  # Philippines
    "VN": 1.40,  # Vietnam
    "TH": 2.00,  # Thailand
    "MY": 2.20,  # Malaysia
    "SG": 5.50,  # Singapore
    "JP": 6.30,  # Japan
    "KR": 5.40,  # South Korea
    "CN": 3.50,  # China
    "RU": 2.60,  # Russia
    "PL": 3.80,  # Poland
    "TR": 2.40,  # Turkey
    "SA": 4.00,  # Saudi Arabia
    "AE": 4.50,  # UAE
    "EG": 1.60,  # Egypt
    "ZA": 2.90,  # South Africa
    "NG": 1.30,  # Nigeria
    "KE": 1.40,  # Kenya
    "DEFAULT": 3.00  # Default for unlisted countries
}

def get_country_rpm(country_code: str = None) -> float:
    """Get RPM rate for a specific country."""
    if not country_code:
        return RPM_RATES["DEFAULT"]
    return RPM_RATES.get(country_code.upper(), RPM_RATES["DEFAULT"])

def calculate_revenue(total_views: int, country_code: str = None, published_at: str = None) -> Dict:
    """
    Calculate estimated revenue based on total views and country-specific RPM.
    
    Args:
        total_views: Total lifetime views of the channel
        country_code: ISO country code (e.g., "US", "IN")
        published_at: Channel creation date in ISO format
    
    Returns:
        Dictionary with revenue breakdown (daily, weekly, monthly, yearly, total)
    """
    if not total_views or total_views <= 0:
        return {
            "daily": 0,
            "weekly": 0,
            "monthly": 0,
            "yearly": 0,
            "total": 0,
            "rpm": 0,
            "country": country_code or "UNKNOWN"
        }
    
    rpm = get_country_rpm(country_code)
    total_revenue = (total_views / 1000) * rpm
    
    # Calculate time-based averages
    days_active = 365  # Default to 1 year if no date provided
    
    if published_at:
        try:
            created_date = datetime.fromisoformat(published_at.replace('Z', '+00:00'))
            days_active = max((datetime.now(created_date.tzinfo) - created_date).days, 1)
        except Exception:
            pass
    
    daily_revenue = total_revenue / days_active
    weekly_revenue = daily_revenue * 7
    monthly_revenue = daily_revenue * 30
    yearly_revenue = daily_revenue * 365
    
    return {
        "daily": round(daily_revenue, 2),
        "weekly": round(weekly_revenue, 2),
        "monthly": round(monthly_revenue, 2),
        "yearly": round(yearly_revenue, 2),
        "total": round(total_revenue, 2),
        "rpm": rpm,
        "country": country_code or "DEFAULT",
        "daysActive": days_active
    }

def get_available_countries() -> Dict[str, str]:
    """Return list of available countries with their names."""
    country_names = {
        "US": "United States",
        "GB": "United Kingdom",
        "CA": "Canada",
        "AU": "Australia",
        "DE": "Germany",
        "FR": "France",
        "IT": "Italy",
        "ES": "Spain",
        "NL": "Netherlands",
        "SE": "Sweden",
        "NO": "Norway",
        "DK": "Denmark",
        "FI": "Finland",
        "BR": "Brazil",
        "MX": "Mexico",
        "AR": "Argentina",
        "IN": "India",
        "PK": "Pakistan",
        "BD": "Bangladesh",
        "ID": "Indonesia",
        "PH": "Philippines",
        "VN": "Vietnam",
        "TH": "Thailand",
        "MY": "Malaysia",
        "SG": "Singapore",
        "JP": "Japan",
        "KR": "South Korea",
        "CN": "China",
        "RU": "Russia",
        "PL": "Poland",
        "TR": "Turkey",
        "SA": "Saudi Arabia",
        "AE": "United Arab Emirates",
        "EG": "Egypt",
        "ZA": "South Africa",
        "NG": "Nigeria",
        "KE": "Kenya",
        "DEFAULT": "Other Countries"
    }
    return country_names
