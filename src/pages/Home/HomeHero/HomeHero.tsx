import React, { FC } from 'react'
import { Link } from 'react-router-dom'
import './HomeHero.scss'
import heroPhone from 'src/assets/home-hero/hero-phone.webp'
import hero1600 from 'src/assets/home-hero/hero-1600.webp'
import hero3178 from 'src/assets/home-hero/hero-3178.webp'
import SearchRecipesInput from 'src/Components/SearchRecipesInput/SearchRecipesInput'
import { RECIPES_PATH } from 'src/routes'
import HomeCookSuggestion from '../HomeCookSuggestion'

const HomeHero: FC = () => {
  return (
    <div className='home-hero'>
      {/* The loading shell in index.html paints the same files at the same widths,
          so this one is already loaded. Change the two together. The phone file is
          a square from the right of the wide one, where the food is. */}
      <picture>
        <source media='(max-width: 500px)' srcSet={heroPhone} width={800} height={800} />
        <source media='(min-width: 1601px)' srcSet={hero3178} />
        <img
          src={hero1600}
          srcSet={`${hero1600}, ${hero3178} 2x`}
          alt='Assorted Foods Background'
          className='background'
          height={1000}
          width={3178}
          title='Assorted Foods Background'
          loading='eager'
          fetchPriority='high'
        />
      </picture>
      <div className='hero-overlay'>
        <h1 className='text'>Save money. Reduce stress. Be healthy.</h1>
        <SearchRecipesInput autoComplete={true} scrollToTopOnFocus />
        <div className='hero-actions'>
          <HomeCookSuggestion />
          <Link to={`${RECIPES_PATH}?priceUnder=300`} className='hero-budget btn'>
            Browse under $3
          </Link>
        </div>
      </div>
    </div>
  )
}

export default HomeHero
